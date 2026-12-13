import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { type JobWithMetadata, PgBoss, type SendOptions } from 'pg-boss';
import { CONFIG, type AppConfig } from './config';
import { Database } from './database';

export const QUEUES = {
  email: 'email.send',
  passwordReset: 'identity.password-reset',
  reservation: 'rental.reservation',
  proposal: 'rp01.propose',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export const PGBOSS_SCHEMA = 'pgboss';
// Yêu cầu giữ lịch cùng mẫu xe (singletonKey) chạy lần lượt theo thứ tự tiếp nhận (BR-S35).
export const QUEUE_POLICY: Partial<Record<QueueName, 'key_strict_fifo'>> = { [QUEUES.reservation]: 'key_strict_fifo' };

// Thư chứa liên kết đặt lại (token nguyên văn) và định danh người dùng: giữ không lâu hơn hạn của token (30 phút),
// tính cả khi chờ thử lại (tối đa khoảng 16 phút) và sau khi hoàn tất.
export const SHORT_LIVED_SECONDS = 1800;
const RETRY: SendOptions = { retryLimit: 5, retryDelay: 30, retryBackoff: true, retentionSeconds: SHORT_LIVED_SECONDS, deleteAfterSeconds: SHORT_LIVED_SECONDS };

// Adapter để pg-boss gửi tác vụ trong cùng giao dịch Prisma: giao dịch hủy thì tác vụ mất (spike P1-5).
export function queueDbOf(tx: Prisma.TransactionClient) {
  return {
    async executeSql(text: string, values: unknown[] = []) {
      const rows = await tx.$queryRawUnsafe<unknown[]>(text, ...values);
      return { rows: rows as never[] };
    },
  };
}

// Schema pgboss và hàng đợi do bước migrate cài (scripts/install-queue); ứng dụng chỉ dùng, không có quyền DDL.
@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Queue');
  private readonly boss: PgBoss;
  private started = false;

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly db: Database,
  ) {
    this.boss = new PgBoss({ connectionString: config.databaseUrl, schema: PGBOSS_SCHEMA, migrate: false, createSchema: false, supervise: config.runWorker, schedule: false });
    this.boss.on('error', (error) => this.logger.error(`pg-boss: ${error.message}`));
  }

  async onModuleInit(): Promise<void> {
    await this.boss.start();
    this.started = true;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.started) await this.boss.stop({ graceful: true, timeout: 10_000 });
  }

  isReady(): boolean {
    return this.started;
  }

  async send(name: QueueName, data: object, options: SendOptions = {}): Promise<void> {
    const tx = this.db.inTransaction() ? this.db.client : null;
    await this.boss.send(name, data, { ...RETRY, ...options, ...(tx && { db: queueDbOf(tx) }) });
  }

  async work<T extends object>(name: QueueName, handler: (data: T, job: { retryCount: number; retryLimit: number }) => Promise<void>, options: { pollingIntervalSeconds?: number; localConcurrency?: number } = {}): Promise<void> {
    if (!this.config.runWorker) return;
    await this.boss.work(name, { ...options, includeMetadata: true as const }, async (jobs: JobWithMetadata<T>[]) => {
      for (const job of jobs) await handler(job.data, job);
    });
  }
}
