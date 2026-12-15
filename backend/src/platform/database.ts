import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { CONFIG, type AppConfig } from './config';
import { currentRequest } from './request-context';

export type Tx = Prisma.TransactionClient;

// Thứ tự khóa toàn cục (docs/backend/05 mục 9). `account` đứng đầu vì lệnh tài khoản không chạm bảng khác.
export const LOCK_ORDER = [
  'account', 'rental_order', 'deposit', 'vehicle', 'vehicle_schedule_hold', 'inspection',
  'incident', 'maintenance_order', 'shift_handover', 'shift', 'cash_float', 'payment',
] as const;
export type LockableTable = (typeof LOCK_ORDER)[number];

const DEFAULT_TIMEOUT_MS = 15_000;

@Injectable()
export class Database implements OnModuleDestroy {
  readonly prisma: PrismaClient;
  private readonly ambient = new AsyncLocalStorage<Tx>();
  private readonly lockRank = new WeakMap<Tx, number>();

  constructor(@Inject(CONFIG) config: AppConfig) {
    this.prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  }

  // Ngoài giao dịch dùng client thường; trong giao dịch thì mọi truy vấn của lệnh dùng chung giao dịch đó.
  get client(): Tx {
    return this.ambient.getStore() ?? this.prisma;
  }

  inTransaction(): boolean {
    return this.ambient.getStore() !== undefined;
  }

  // Một lệnh ghi = một giao dịch READ COMMITTED. Gọi lồng nhau thì tham gia giao dịch hiện có.
  async run<T>(fn: (tx: Tx) => Promise<T>, options: { timeoutMs?: number } = {}): Promise<T> {
    const existing = this.ambient.getStore();
    if (existing) return fn(existing);
    return this.prisma.$transaction(
      async (tx) => {
        // Trigger của nhóm đọc app.staff_id để biết người thao tác (ERD-19).
        await tx.$executeRaw`SELECT set_config('app.staff_id', ${currentRequest()?.actorId ?? ''}, true)`;
        return this.ambient.run(tx, () => fn(tx));
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxWait: 5_000,
      },
    );
  }

  // Khóa dòng theo thứ tự toàn cục để hai lệnh chạm nhiều bảng không khóa chéo nhau.
  async lock(table: LockableTable, ids: string[]): Promise<void> {
    const tx = this.ambient.getStore();
    if (!tx) throw new Error('lock chỉ dùng được trong giao dịch');
    const rank = LOCK_ORDER.indexOf(table);
    if (rank < (this.lockRank.get(tx) ?? -1)) throw new Error(`Khóa ${table} sai thứ tự toàn cục`);
    this.lockRank.set(tx, rank);
    const sorted = [...new Set(ids)].sort();
    await tx.$queryRawUnsafe(`SELECT id FROM "${table}" WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, sorted);
  }

  async onModuleDestroy(): Promise<void> {
    await this.prisma.$disconnect();
  }
}
