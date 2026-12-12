import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { RentalOrder } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { PaymentsService } from '../finance/payments.service';
import { paidRental } from '../finance/rental-fee';
import { InspectionService } from '../inspection/inspection.service';
import type { CancelCause } from '../finance/pending-refund';
import { ParametersService } from '../policy/parameters.service';
import { canCancelFor, canSeeOrder, cancellable } from './order-policy';
import type { CancellationQuoteView, CancelOrderDto } from './orders.dto';

const HOLD_SWEEP_MS = 15_000;
const PREPARE_SWEEP_MS = 5 * 60_000;
const HOLD_EXPIRED_REASON = 'Hết thời hạn giữ chỗ chờ đặt cọc';
const NO_SHOW_SWEEP_MS = 60_000;
const NO_SHOW_REASON = 'Khách không đến nhận xe';

@Injectable()
export class OrderCommandsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Orders');
  private sweepers: NodeJS.Timeout[] = [];

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly parameters: ParametersService,
    private readonly payments: PaymentsService,
    private readonly inspections: InspectionService,
  ) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    const every = (ms: number, name: string, job: () => Promise<unknown>) => setInterval(() => void job().catch((e: Error) => this.logger.error(`${name}: ${e.message}`)), ms);
    this.sweepers = [every(HOLD_SWEEP_MS, 'Quét hạn giữ chỗ', () => this.expireHolds()), every(PREPARE_SWEEP_MS, 'Chuẩn bị xe', () => this.prepareVehicles()), every(NO_SHOW_SWEEP_MS, 'Khách không đến', () => this.expireNoShows())];
  }

  onModuleDestroy(): void {
    this.sweepers.forEach(clearInterval);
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

  // Chỉ ROM chọn được nguyên nhân (D-37); khách và NVVH luôn theo chính sách hủy.
  private cause(scope: AccessScope, given: CancelCause | undefined): CancelCause {
    if (given && scope.activeRole !== 'ROM') throw problems.validation([{ field: 'cause', code: 'NOT_ALLOWED_FOR_ROLE' }]);
    return given ?? 'CUSTOMER_REQUEST';
  }

  // R05 do người dùng.
  async cancel(scope: AccessScope, id: string, ifMatch: string | undefined, dto: CancelOrderDto): Promise<void> {
    const missing = scope.activeRole === 'ROM' ? (['cause', 'reason'] as const).filter((f) => !dto[f]) : [];
    if (missing.length > 0) throw problems.validation(missing.map((field) => ({ field, code: 'REQUIRED' })));
    const cause = this.cause(scope, dto.cause);
    await this.db.run(async (tx) => {
      const order = await this.load(tx, id);
      if (!canCancelFor(scope, order)) throw problems.forbidden('Không được hủy đơn này');
      assertIfMatch(ifMatch, order.version);
      if (order.status !== 'CONFIRMED') throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "cancel" từ ${order.status}`);
      if (!cancellable(scope, order, this.clock.now())) {
        throw problems.guardFailed('Đã qua giờ nhận xe, hãy liên hệ cơ sở', [{ code: 'PICKUP_TIME_PASSED', target: 'pickupAt' }]);
      }
      // D-45: tiền thuê hoàn tại quầy, nên khách đã trả tiền thuê phải hủy tại quầy.
      const rent = paidRental(await tx.orderCharge.findMany({ where: { rental_order_id: id } }), order.actual_pickup_at);
      if (rent && scope.audience === 'customer') throw problems.guardFailed('Đơn đã trả tiền thuê, hãy hủy tại quầy', [{ code: 'RENTAL_FEE_PAID', target: 'rentalOrder' }]);
      await this.release(tx, order, dto.reason?.trim() || null, scope, cause);
      if (rent) await this.payments.refundRental(tx, scope, order, rent.id);
    });
  }

  // Đơn CONFIRMED kết thúc trước khi giao (R05, R06): xử lý cọc (D11, hoặc D03/D04), K06, giải phóng lịch, V03. scope null là Hệ thống.
  private async release(tx: Tx, order: RentalOrder, reason: string | null, scope: AccessScope | null, cause: CancelCause = 'CUSTOMER_REQUEST', to: 'CANCELLED' | 'NO_SHOW' = 'CANCELLED'): Promise<void> {
    const found = await tx.deposit.findUnique({ where: { rental_order_id: order.id }, select: { id: true } });
    if (found) await this.db.lock('deposit', [found.id]);
    const deposit = await tx.deposit.findUnique({ where: { rental_order_id: order.id } });
    if (deposit?.status === 'PENDING') await tx.deposit.update({ where: { id: deposit.id }, data: { status: 'CANCELLED', closed_at: this.clock.now(), version: { increment: 1 } } });
    else if (deposit?.status === 'HELD') await this.payments.closeCancelled(tx, order, deposit, await this.cancellationTerms(tx, order.id), cause);
    if (order.vehicle_id) await tx.vehicle.updateMany({ where: { id: order.vehicle_id, status: 'RESERVED' }, data: { status: 'AVAILABLE', version: { increment: 1 } } });
    await tx.vehicleScheduleHold.updateMany({ where: { rental_order_id: order.id, is_active: true }, data: { is_active: false } });
    await this.inspections.voidForOrder(tx, order.id, reason ?? 'Đơn đã hủy', scope === null ? null : undefined);
    const updated = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: to, cancel_reason: reason, hold_expires_at: null, version: { increment: 1 } } });
    await this.audit.record({ action: to === 'NO_SHOW' ? 'NO_SHOW' : 'CANCEL', entityType: 'RentalOrder', entityId: order.id, entityVersion: updated.version, fromState: order.status, toState: updated.status, branchId: order.pickup_branch_id, ...(scope === null && { actorId: null }), payload: { transition: to === 'NO_SHOW' ? 'R06' : 'R05', cause } });
  }

  // H và mức mất cọc đã chốt trên đơn, không theo tham số hiện hành (BR-S15).
  private async cancellationTerms(tx: Tx, orderId: string): Promise<{ H: number; FORFEIT_RATE: number }> {
    const snapshot = await tx.priceSnapshot.findUniqueOrThrow({ where: { rental_order_id: orderId }, select: { policy_values: true } });
    return snapshot.policy_values as { H: number; FORFEIT_RATE: number };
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

  // R06: quá giờ nhận cộng W đã chốt trên đơn mà khách không đến. Đã ghi giấy tờ hoặc đang lập biên bản
  // nghĩa là khách đã tới quầy: để nhân viên quyết định, không tự tịch thu cọc (D-41).
  async expireNoShows(): Promise<number> {
    const now = this.clock.now();
    // Đã thu tiền thuê cũng là đã tới quầy.
    const absent = { status: 'CONFIRMED', order_charges: { none: {} }, documents: { none: {} }, renter_verifications: { none: {} }, inspections: { none: { status: { not: 'VOIDED' } } } };
    const due = await this.db.client.rentalOrder.findMany({ where: { ...absent, pickup_at: { lt: now } }, select: { id: true, pickup_at: true, price_snapshot: { select: { policy_values: true } } } });
    let marked = 0;
    for (const { id, pickup_at, price_snapshot } of due) {
      const { W } = price_snapshot!.policy_values as { W: number };
      if (now.getTime() - pickup_at.getTime() <= W * 60_000) continue;
      await this.db.run(async (tx) => {
        await this.load(tx, id);
        const order = await tx.rentalOrder.findFirst({ where: { id, ...absent } });
        if (!order) return;
        await this.release(tx, order, NO_SHOW_REASON, null, 'CUSTOMER_REQUEST', 'NO_SHOW');
        marked += 1;
      });
    }
    return marked;
  }

  // V02: giữ xe cho đơn khi còn cách giờ nhận không quá khoảng đệm đã chốt trên đơn. Xe chưa rảnh thì chờ lần quét sau.
  async prepareVehicles(): Promise<number> {
    const now = this.clock.now();
    const waiting = await this.db.client.rentalOrder.findMany({
      where: { status: 'CONFIRMED', vehicle: { status: 'AVAILABLE' } },
      select: { id: true, pickup_at: true, price_snapshot: { select: { policy_values: true } } },
      orderBy: { pickup_at: 'asc' },
    });
    let reserved = 0;
    for (const { id, pickup_at, price_snapshot } of waiting) {
      const { BUFFER_MINUTES } = price_snapshot!.policy_values as { BUFFER_MINUTES: number };
      if (pickup_at.getTime() - now.getTime() > BUFFER_MINUTES * 60_000) continue;
      await this.db.run(async (tx) => {
        const order = await this.load(tx, id);
        if (order.status !== 'CONFIRMED') return;
        await this.db.lock('vehicle', [order.vehicle_id!]);
        const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: order.vehicle_id! } });
        if (vehicle.status !== 'AVAILABLE') return;
        const updated = await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: 'RESERVED', version: { increment: 1 } } });
        await this.audit.record({ action: 'RESERVE', entityType: 'Vehicle', entityId: vehicle.id, entityVersion: updated.version, fromState: vehicle.status, toState: updated.status, branchId: vehicle.managing_branch_id, actorId: null, payload: { transition: 'V02', rentalOrderId: id } });
        reserved += 1;
      });
    }
    return reserved;
  }

  // Số tiền theo H và mức mất cọc đã chốt trong Price Snapshot, không theo tham số hiện hành (BR-S15).
  async cancellationQuote(scope: AccessScope, id: string, given?: CancelCause): Promise<CancellationQuoteView> {
    const cause = this.cause(scope, given);
    const order = await this.db.client.rentalOrder.findUnique({ where: { id }, include: { deposit: true, price_snapshot: true, order_charges: true } });
    if (!order) throw problems.notFound('Không có đơn');
    if (!canSeeOrder(scope, order)) throw problems.forbidden('Đơn ngoài phạm vi');
    const frozen = order.price_snapshot?.policy_values as { H: number; FORFEIT_RATE: number } | undefined;
    const H = frozen?.H ?? (await this.parameters.current('H'));
    const forfeitRate = frozen?.FORFEIT_RATE ?? (await this.parameters.current('FORFEIT_RATE'));
    const rent = paidRental(order.order_charges, order.actual_pickup_at);
    const depositPaid = Number(order.deposit?.held_amount ?? 0);
    const late = cause === 'CUSTOMER_REQUEST' && order.pickup_at.getTime() - this.clock.now().getTime() < H * 3600_000;
    const forfeitAmount = late ? Math.round((depositPaid * forfeitRate) / 100) : 0;
    return {
      rentalOrderId: id, cancellable: cancellable(scope, order, this.clock.now()) && !(rent && scope.audience === 'customer'),
      rentalRefund: order.status === 'CONFIRMED' ? Number(rent?.amount ?? 0) : 0,
      depositPaid, forfeitAmount, refundAmount: depositPaid - forfeitAmount, policy: { H, forfeitRate },
    };
  }
}
