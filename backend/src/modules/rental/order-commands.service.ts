import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { RentalOrder, Vehicle } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { vnDateOf } from '../../platform/vn-date';
import { assertIfMatch } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { PaymentsService } from '../finance/payments.service';
import { paidRental } from '../finance/rental-fee';
import { reservedForOrder } from '../fleet/vehicle-reservation';
import { ReadinessService } from '../inspection/readiness.service';
import { InspectionService } from '../inspection/inspection.service';
import type { CancelCause } from '../finance/pending-refund';
import { ParametersService } from '../policy/parameters.service';
import { canCancelFor, canSeeOrder, cancellable } from './order-policy';
import type { CancellationQuoteView, CancelOrderDto, SwapOptions, VehicleSwapDto } from './orders.dto';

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
    private readonly readiness: ReadinessService,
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
    if (order.vehicle_id) await this.db.lock('vehicle', [order.vehicle_id]);
    await tx.vehicleScheduleHold.updateMany({ where: { rental_order_id: order.id, is_active: true }, data: { is_active: false } });
    await this.inspections.voidForOrder(tx, order.id, reason ?? 'Đơn đã hủy', scope === null ? null : undefined);
    const updated = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: to, cancel_reason: reason, hold_expires_at: null, version: { increment: 1 } } });
    await this.releaseVehicle(tx, order, scope);
    await this.audit.record({ action: to === 'NO_SHOW' ? 'NO_SHOW' : 'CANCEL', entityType: 'RentalOrder', entityId: order.id, entityVersion: updated.version, fromState: order.status, toState: updated.status, branchId: order.pickup_branch_id, ...(scope === null && { actorId: null }), payload: { transition: to === 'NO_SHOW' ? 'R06' : 'R05', cause } });
  }

  private async swapOrder(tx: Tx, scope: AccessScope, id: string) {
    const order = await tx.rentalOrder.findUnique({
      where: { id }, include: { model: true, contract: { select: { policy_id: true, version_no: true, confirmed_at: true } }, price_snapshot: true, schedule_holds: { where: { is_active: true } } },
    });
    if (!order) throw problems.notFound('Không có đơn');
    if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
    const hold = order.schedule_holds[0];
    if (order.status !== 'CONFIRMED' || !order.vehicle_id || !hold || !order.price_snapshot) {
      throw problems.conflict('INVALID_TRANSITION', 'Đơn không còn chờ giao xe');
    }
    const { BUFFER_MINUTES } = order.price_snapshot.policy_values as { BUFFER_MINUTES: number };
    const prepare = order.pickup_at.getTime() - this.clock.now().getTime() <= BUFFER_MINUTES * 60_000;
    const contract = order.contract;
    // Chưa ký thì chưa ràng buộc điều khoản nào; đã ký thì chỉ phiên bản có điều khoản thay thế (D-48).
    const canUpgrade = !contract?.confirmed_at || this.config.termsSubstitutionVersions.some(
      (version) => version.policy_id === contract.policy_id && version.version_no === contract.version_no,
    );
    return { order, hold, prepare, canUpgrade, previousId: order.vehicle_id, dailyRate: Number(order.price_snapshot.daily_rate) };
  }

  private async candidates(tx: Tx, context: Awaited<ReturnType<OrderCommandsService['swapOrder']>>) {
    const { order, hold, prepare, previousId } = context;
    return tx.$queryRaw<{ id: string; plate: string; model: string; name: string; rate: number | null }[]>`
      SELECT v.id, v.plate_number AS plate, m.id AS model, concat(m.brand, ' ', m.model_name) AS name,
             p.daily_rate::float8 AS rate
      FROM vehicle v JOIN vehicle_model m ON m.id = v.model_id
      LEFT JOIN price_list p ON p.model_id = m.id AND tstzrange(p.effective_from, p.effective_to) @> ${this.clock.now()}::timestamptz
      WHERE v.id <> ${previousId}::uuid AND v.managing_branch_id = ${order.pickup_branch_id}::uuid
        AND (m.id = ${order.model_id}::uuid OR (${context.canUpgrade} AND p.daily_rate >= ${context.dailyRate}))
        AND m.vehicle_type::text = ${order.model.vehicle_type} AND v.status NOT IN ('MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED')
        AND (NOT ${prepare} OR v.status = 'AVAILABLE')
        AND fn_vehicle_docs_valid(v.id, ${order.return_at}::timestamptz::date)
        AND NOT EXISTS (SELECT 1 FROM vehicle_schedule_hold h WHERE h.vehicle_id = v.id AND h.is_active
                        AND tstzrange(h.start_at, h.end_at) && tstzrange(${hold.start_at}, ${hold.end_at}))
      ORDER BY v.id`;
  }

  async swapOptions(scope: AccessScope, id: string): Promise<SwapOptions> {
    const context = await this.swapOrder(this.db.client, scope, id);
    const vehicles = await this.candidates(this.db.client, context);
    const sameModel = vehicles.filter((v) => v.model === context.order.model_id).map((v) => ({ id: v.id, plate: v.plate }));
    const alternatives = new Map<string, SwapOptions['otherModels'][number]>();
    for (const v of vehicles) {
      if (v.model !== context.order.model_id && v.rate !== null) {
        alternatives.set(v.model, { vehicleModelId: v.model, name: v.name, dailyRate: v.rate, rateDifference: v.rate - context.dailyRate });
      }
    }
    return { sameModel, otherModels: [...alternatives.values()] };
  }

  private async assertReplacement(tx: Tx, context: Awaited<ReturnType<OrderCommandsService['swapOrder']>>, modelId: string) {
    const { order, previousId, prepare } = context;
    const [fault] = await tx.$queryRaw<{ blocked: boolean }[]>`
      SELECT v.status IN ('OUT_OF_SERVICE', 'RETIRED', 'MAINTENANCE')
        OR (${prepare} AND v.status NOT IN ('AVAILABLE', 'RESERVED'))
        OR NOT fn_vehicle_docs_valid(v.id, ${order.return_at}::timestamptz::date)
        OR EXISTS (SELECT 1 FROM inspection i JOIN inspection_item item ON item.inspection_id = i.id
                   WHERE i.rental_order_id = ${order.id}::uuid AND i.vehicle_id = v.id
                     AND i.inspection_type = 'PICKUP' AND i.status IN ('RECORDED', 'IN_PROGRESS')
                     AND item.item_code = 'XAC_NHAN_KHACH' AND item.result = 'ESCALATED') AS blocked
      FROM vehicle v WHERE v.id = ${previousId}::uuid`;
    if (!fault?.blocked) throw problems.guardFailed('Xe đã phân vẫn đủ điều kiện giao', [{ target: 'vehicleId', code: 'NOT_ELIGIBLE' }]);
    if (modelId === order.model_id) return;
    const [license] = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT l.required_license_class = 'NONE' OR EXISTS (
        SELECT 1 FROM rental_order_document link JOIN identity_document d ON d.id = link.identity_document_id
        WHERE link.rental_order_id = ${order.id}::uuid AND d.doc_type = 'GPLX'
          AND fn_license_covers(d.license_class, l.required_license_class)
          AND (d.expiry_date IS NULL OR d.expiry_date >= ${vnDateOf(order.pickup_at)}::date)
      ) AS ok FROM v_vehicle_model_license l WHERE l.model_id = ${modelId}::uuid`;
    if (!license?.ok) throw problems.guardFailed('Cần GPLX phù hợp với mẫu thay thế', [{ code: 'LICENSE_CLASS_INSUFFICIENT', target: 'licenseClass' }]);
  }

  async swap(scope: AccessScope, id: string, ifMatch: string | undefined, dto: VehicleSwapDto): Promise<void> {
    if (dto.vehicleId && dto.vehicleModelId) throw problems.validation([{ field: 'vehicleModelId', code: 'INVALID_VALUE' }]);
    if (dto.reason.trim().length < 5) throw problems.validation([{ field: 'reason', code: 'INVALID_VALUE' }]);
    await this.db.run(async (tx) => {
      await this.db.lock('rental_order', [id]);
      const context = await this.swapOrder(tx, scope, id);
      const { order, hold, previousId, prepare } = context;
      assertIfMatch(ifMatch, order.version);
      const modelId = dto.vehicleModelId ?? order.model_id;
      if (modelId !== order.model_id && !context.canUpgrade) {
        throw problems.guardFailed('Hợp đồng đã ký chưa có điều khoản thay xe khác mẫu', [{ code: 'SUBSTITUTION_NOT_IN_CONTRACT', target: 'vehicleModelId' }]);
      }
      const candidate = (await this.candidates(tx, context)).find((v) => v.model === modelId && (!dto.vehicleId || dto.vehicleId === v.id));
      if (!candidate) throw problems.conflict('NO_VEHICLE_AVAILABLE', 'Không còn xe phù hợp');
      await this.db.lock('vehicle', [previousId, candidate.id]);
      await this.db.lock('vehicle_schedule_hold', [hold.id]);
      if (!(await this.candidates(tx, context)).some((v) => v.id === candidate.id && v.model === modelId)) {
        throw problems.conflict('NO_VEHICLE_AVAILABLE', 'Xe vừa hết lịch');
      }
      const open = await tx.inspection.findMany({ where: { rental_order_id: id, status: { in: ['IN_PROGRESS', 'RECORDED'] } }, select: { id: true } });
      if (open.length) await this.db.lock('inspection', open.map((row) => row.id));
      await this.assertReplacement(tx, context, modelId);
      const updated = await tx.rentalOrder.update({ where: { id }, data: { model_id: modelId, vehicle_id: candidate.id, version: { increment: 1 } } });
      await tx.vehicleScheduleHold.update({ where: { id: hold.id }, data: { vehicle_id: candidate.id } });
      await this.inspections.voidForOrder(tx, id, dto.reason.trim());
      if (prepare) {
        await this.releaseVehicle(tx, order, scope);
        await this.reserveVehicle(tx, await tx.vehicle.findUniqueOrThrow({ where: { id: candidate.id } }), id);
      }
      await this.audit.record({ action: 'VEHICLE_SWAP', entityType: 'RentalOrder', entityId: id, entityVersion: updated.version, branchId: order.pickup_branch_id,
        payload: { previousId, vehicleId: candidate.id, previousModelId: order.model_id, modelId, reason: dto.reason.trim() } });
      await tx.notification.create({ data: { recipient_account_id: order.customer_id, notif_type: 'VEHICLE_SWAP', channel: 'IN_APP',
        ref_type: 'RentalOrder', ref_id: id, sent_at: this.clock.now(), content: dto.customerMessage?.trim() || 'Cơ sở đã đổi xe cho chuyến của bạn.' } });
    });
  }

  private async releaseVehicle(tx: Tx, order: RentalOrder, scope: AccessScope | null): Promise<void> {
    if (order.vehicle_id) {
      const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: order.vehicle_id } });
      if (vehicle.status === 'RESERVED' && !(await this.readiness.suspendIfExpired(tx, vehicle))
        && await reservedForOrder(tx, vehicle.id, order.id)) {
        const released = await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: 'AVAILABLE', version: { increment: 1 } } });
        await this.audit.record({ action: 'RELEASE', entityType: 'Vehicle', entityId: vehicle.id, entityVersion: released.version, fromState: vehicle.status, toState: released.status, branchId: vehicle.managing_branch_id, ...(scope === null && { actorId: null }), payload: { transition: 'V03', rentalOrderId: order.id } });
      }
    }
  }

  private async reserveVehicle(tx: Tx, vehicle: Vehicle, id: string): Promise<void> {
    const updated = await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: 'RESERVED', version: { increment: 1 } } });
    await this.audit.record({ action: 'RESERVE', entityType: 'Vehicle', entityId: vehicle.id, entityVersion: updated.version, fromState: vehicle.status, toState: updated.status, branchId: vehicle.managing_branch_id, actorId: null, payload: { transition: 'V02', rentalOrderId: id } });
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
        await this.reserveVehicle(tx, vehicle, id);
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
