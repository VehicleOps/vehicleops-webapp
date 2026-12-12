import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { RentalOrder } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { ParametersService } from '../policy/parameters.service';
import { canCancelFor, canSeeOrder, cancellable } from './order-policy';
import type { CancellationQuoteView } from './orders.dto';

const HOLD_SWEEP_MS = 15_000;
const HOLD_EXPIRED_REASON = 'Hết thời hạn giữ chỗ chờ đặt cọc';

@Injectable()
export class OrderCommandsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Orders');
  private sweeper: NodeJS.Timeout | undefined;

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly parameters: ParametersService,
  ) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    this.sweeper = setInterval(() => void this.expireHolds().catch((e: Error) => this.logger.error(`Quét hạn giữ chỗ: ${e.message}`)), HOLD_SWEEP_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  private async load(tx: Tx, id: string): Promise<RentalOrder> {
    await this.db.lock('rental_order', [id]);
    const order = await tx.rentalOrder.findUnique({ where: { id } });
    if (!order) throw problems.notFound('Không có đơn');
    return order;
  }

  // R04: đơn chờ duyệt chưa giữ lịch, chưa có cọc nên chỉ đổi trạng thái.
  async reject(scope: AccessScope, id: string, ifMatch: string | undefined, reason: string): Promise<void> {
    await this.db.run(async (tx) => {
      const order = await this.load(tx, id);
      if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      assertIfMatch(ifMatch, order.version);
      if (order.status !== 'PENDING_APPROVAL') throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "reject" từ ${order.status}`);
      const updated = await tx.rentalOrder.update({ where: { id }, data: { status: 'REJECTED', cancel_reason: reason.trim(), version: { increment: 1 } } });
      await this.audit.record({ action: 'REJECT', entityType: 'RentalOrder', entityId: id, entityVersion: updated.version, fromState: order.status, toState: updated.status, branchId: order.pickup_branch_id, payload: { transition: 'R04' } });
    });
  }

  // R05 do người dùng.
  async cancel(scope: AccessScope, id: string, ifMatch: string | undefined, reason: string | undefined): Promise<void> {
    await this.db.run(async (tx) => {
      const order = await this.load(tx, id);
      if (!canCancelFor(scope, order)) throw problems.forbidden('Không được hủy đơn này');
      assertIfMatch(ifMatch, order.version);
      if (order.status !== 'CONFIRMED') throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "cancel" từ ${order.status}`);
      if (!cancellable(scope, order, this.clock.now())) {
        throw problems.guardFailed('Đã qua giờ nhận xe, hãy liên hệ cơ sở', [{ code: 'PICKUP_TIME_PASSED', target: 'pickupAt' }]);
      }
      await this.release(tx, order, reason?.trim() || null);
    });
  }

  // Hủy đơn CONFIRMED chưa đặt cọc: D11, giải phóng lịch, V03. actorId null là Hệ thống.
  private async release(tx: Tx, order: RentalOrder, reason: string | null, actorId?: null): Promise<void> {
    const found = await tx.deposit.findUnique({ where: { rental_order_id: order.id }, select: { id: true } });
    if (found) await this.db.lock('deposit', [found.id]);
    const deposit = await tx.deposit.findUnique({ where: { rental_order_id: order.id } });
    // Hoàn hoặc giữ cọc đã thu cần giao dịch thanh toán (D03, D04), làm cùng phần thanh toán.
    if (deposit && deposit.status !== 'PENDING') throw problems.guardFailed('Đơn đã đặt cọc, chưa hủy được tại đây', [{ code: 'DEPOSIT_HELD', target: 'deposit' }]);
    if (deposit) await tx.deposit.update({ where: { id: deposit.id }, data: { status: 'CANCELLED', closed_at: this.clock.now(), version: { increment: 1 } } });
    if (order.vehicle_id) await tx.vehicle.updateMany({ where: { id: order.vehicle_id, status: 'RESERVED' }, data: { status: 'AVAILABLE', version: { increment: 1 } } });
    await tx.vehicleScheduleHold.updateMany({ where: { rental_order_id: order.id, is_active: true }, data: { is_active: false } });
    const updated = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: 'CANCELLED', cancel_reason: reason, hold_expires_at: null, version: { increment: 1 } } });
    await this.audit.record({ action: 'CANCEL', entityType: 'RentalOrder', entityId: order.id, entityVersion: updated.version, fromState: order.status, toState: updated.status, branchId: order.pickup_branch_id, ...(actorId === null && { actorId }), payload: { transition: 'R05' } });
  }

  // BR-S36: hết P phút chưa giữ cọc thì hủy. Mỗi đơn một giao dịch và kiểm lại sau khi khóa.
  async expireHolds(): Promise<number> {
    const now = this.clock.now();
    const due = await this.db.client.rentalOrder.findMany({ where: { status: 'CONFIRMED', hold_expires_at: { lte: now }, deposit: { status: 'PENDING' } }, select: { id: true } });
    let cancelled = 0;
    for (const { id } of due) {
      await this.db.run(async (tx) => {
        const order = await this.load(tx, id);
        if (order.status !== 'CONFIRMED' || !order.hold_expires_at || order.hold_expires_at > now) return;
        await this.release(tx, order, HOLD_EXPIRED_REASON, null);
        cancelled += 1;
      });
    }
    return cancelled;
  }

  // Số tiền theo H và mức mất cọc đã chốt trong Price Snapshot, không theo tham số hiện hành (BR-S15).
  async cancellationQuote(scope: AccessScope, id: string): Promise<CancellationQuoteView> {
    const order = await this.db.client.rentalOrder.findUnique({ where: { id }, include: { deposit: true, price_snapshot: true } });
    if (!order) throw problems.notFound('Không có đơn');
    if (!canSeeOrder(scope, order)) throw problems.forbidden('Đơn ngoài phạm vi');
    const frozen = order.price_snapshot?.policy_values as { H: number; FORFEIT_RATE: number } | undefined;
    const H = frozen?.H ?? (await this.parameters.current('H'));
    const forfeitRate = frozen?.FORFEIT_RATE ?? (await this.parameters.current('FORFEIT_RATE'));
    const depositPaid = Number(order.deposit?.held_amount ?? 0);
    const late = order.pickup_at.getTime() - this.clock.now().getTime() < H * 3600_000;
    const forfeitAmount = late ? Math.round((depositPaid * forfeitRate) / 100) : 0;
    return {
      rentalOrderId: id, cancellable: cancellable(scope, order, this.clock.now()),
      depositPaid, forfeitAmount, refundAmount: depositPaid - forfeitAmount, policy: { H, forfeitRate },
    };
  }
}
