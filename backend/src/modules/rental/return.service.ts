import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit, Inject } from '@nestjs/common';
import type { RentalOrder } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { vehicleRecovery } from '../fleet/vehicle-recovery';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch, etagOf } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { remainingDebt } from '../finance/pending-refund';
import { SettlementService, type SettledDeposit, type SettlementTerms } from '../finance/settlement.service';
import { IncidentService } from '../incident/incident.service';
import { InspectionService } from '../inspection/inspection.service';
import { lateCharge } from './pricing';
import type { ManagerDecision, ManagerDecisionResult, ReturnVehicleDto } from './return.dto';

const OVERDUE_SWEEP_MS = 60_000;
const DEPOSIT_SWEEP_MS = 60_000;

export interface ReturnPolicy extends SettlementTerms {
  G: number;
  M: number;
  BUFFER_MINUTES: number;
}

@Injectable()
export class ReturnService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Returns');
  private sweepers: NodeJS.Timeout[] = [];

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly settlement: SettlementService,
    private readonly incidents: IncidentService,
    private readonly inspections: InspectionService,
  ) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    const every = (ms: number, name: string, job: () => Promise<unknown>) => setInterval(() => void job().catch((e: Error) => this.logger.error(`${name}: ${e.message}`)), ms);
    this.sweepers = [every(OVERDUE_SWEEP_MS, 'Quá hạn trả', () => this.markOverdue()), every(DEPOSIT_SWEEP_MS, 'Kết thúc tiền cọc', () => this.closeDueDeposits())];
  }

  onModuleDestroy(): void {
    this.sweepers.forEach(clearInterval);
  }

  private async policyOf(tx: Tx, orderId: string) {
    const snapshot = await tx.priceSnapshot.findUniqueOrThrow({ where: { rental_order_id: orderId } });
    return { policy: snapshot.policy_values as unknown as ReturnPolicy, rates: { dailyRate: Number(snapshot.daily_rate), hourlyRate: Number(snapshot.hourly_rate) } };
  }

  // R10, R11 kèm V05 và phí trễ (BR-P03). Trả xe tại chi nhánh khác chuyển quyền quản lý xe (BR-S30).
  async receive(scope: AccessScope, orderId: string, ifMatch: string | undefined, dto: ReturnVehicleDto): Promise<void> {
    await this.db.run(async (tx) => {
      await this.db.lock('rental_order', [orderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: orderId } });
      if (!order) throw problems.notFound('Không có đơn');
      if (!canAccessBranch(scope, order.return_branch_id)) throw problems.forbidden('Đơn trả tại chi nhánh khác');
      assertIfMatch(ifMatch, order.version);
      if (order.status !== 'IN_PROGRESS' && order.status !== 'OVERDUE') throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "return" từ ${order.status}`);
      await this.db.lock('vehicle', [order.vehicle_id!]);
      const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: order.vehicle_id! } });
      let returnedAt = this.clock.now();
      if (vehicle.status === 'OUT_OF_SERVICE') {
        const suspension = await vehicleRecovery(tx, vehicle.id, order.id);
        if (!suspension?.recoveredAt) {
          throw problems.guardFailed('Xe chưa được xác nhận thu hồi cho đơn này', [{ code: suspension ? 'RECOVERY_REQUIRED' : 'V06_REQUIRED', target: 'vehicle' }]);
        }
        returnedAt = suspension.recoveredAt;
      } else if (vehicle.status !== 'IN_USE') {
        throw problems.conflict('INVALID_TRANSITION', 'Xe không ở trạng thái đang thuê');
      }
      const pickup = await tx.inspection.findFirst({ where: { rental_order_id: orderId, inspection_type: 'PICKUP', void_reason: null }, select: { odometer: true } });
      if (dto.odo < Math.max(vehicle.odometer, pickup?.odometer ?? 0)) throw problems.validation([{ field: 'odo', code: 'LESS_THAN_PREVIOUS' }]);

      const { policy, rates } = await this.policyOf(tx, orderId);
      const late = lateCharge(order.return_at, returnedAt, policy.G, rates, policy.M);
      // Đơn đổi trước: trigger đổi chi nhánh của xe chỉ cho phép khi đơn one-way đã ghi giờ trả.
      const returned = await tx.rentalOrder.update({ where: { id: orderId }, data: { status: 'RETURNED', actual_return_at: returnedAt, version: { increment: 1 } } });
      const car = await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: 'RETURNED_INSPECTING', odometer: dto.odo, managing_branch_id: order.return_branch_id, version: { increment: 1 } } });
      // Trả sớm thì giải phóng phần lịch còn lại, vẫn giữ khoảng đệm quay vòng; trả trễ không kéo dài để không đụng đơn kế tiếp.
      // Xe thu hồi có thể về chi nhánh sau lúc ROM xác nhận nhiều ngày, nên khoảng đệm tính từ lúc nhận thực tế.
      const freeAt = new Date(this.clock.now().getTime() + policy.BUFFER_MINUTES * 60_000);
      await tx.vehicleScheduleHold.updateMany({ where: { rental_order_id: orderId, is_active: true, end_at: { gt: freeAt }, start_at: { lt: freeAt } }, data: { end_at: freeAt } });
      if (late.amount > 0) await this.settlement.addCharge(tx, orderId, late.amount);
      await this.audit.record({ action: 'RETURN', entityType: 'RentalOrder', entityId: orderId, entityVersion: returned.version, fromState: order.status, toState: returned.status, branchId: order.return_branch_id, payload: { transition: order.status === 'OVERDUE' ? 'R11' : 'R10', lateHours: late.lateHours, lateFee: late.amount } });
      await this.audit.record({ action: 'RETURN', entityType: 'Vehicle', entityId: car.id, entityVersion: car.version, fromState: vehicle.status, toState: car.status, branchId: order.return_branch_id, payload: { transition: 'V05', odometer: dto.odo, energyLevel: dto.energyLevel } });
    });
  }

  // R12 và quyết toán cọc (D05 đến D07), trong giao dịch xác nhận biên bản nhận lại.
  async close(tx: Tx, order: RentalOrder): Promise<{ order: RentalOrder; deposit: SettledDeposit }> {
    const closed = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: 'OPERATIONALLY_CLOSED', version: { increment: 1 } } });
    await this.audit.record({ action: 'CLOSE_OPERATIONS', entityType: 'RentalOrder', entityId: order.id, entityVersion: closed.version, fromState: order.status, toState: closed.status, branchId: order.return_branch_id, actorId: null, payload: { transition: 'R12' } });
    const { policy } = await this.policyOf(tx, order.id);
    return { order: closed, deposit: await this.settlement.settle(tx, closed, policy, await this.incidents.hasOpen(order.id)) };
  }

  // K07 hoặc K03 của ROM với biên bản nhận lại mà khách không đồng ý.
  async decide(scope: AccessScope, inspectionId: string, ifMatch: string | undefined, note: string, kind: ManagerDecision['kind']): Promise<ManagerDecisionResult> {
    return this.db.run(async (tx) => {
      const found = await tx.inspection.findUnique({ where: { id: inspectionId }, select: { rental_order_id: true, vehicle_id: true } });
      if (!found) throw problems.notFound('Không có biên bản');
      await this.db.lock('rental_order', [found.rental_order_id]);
      const deposit = await tx.deposit.findUnique({ where: { rental_order_id: found.rental_order_id }, select: { id: true } });
      if (deposit) await this.db.lock('deposit', [deposit.id]);
      let inspection: { id: string; status: string; version: number };
      if (kind === 'REQUEST_REVISION') inspection = await this.inspections.requestRevision(tx, scope, inspectionId, ifMatch, note);
      else {
        inspection = (await this.inspections.confirmWithObjection(tx, scope, inspectionId, ifMatch, note)).inspection;
        const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id: found.rental_order_id } });
        if (order.status !== 'RETURNED') throw problems.guardFailed('Đơn chưa nhận lại xe', [{ code: 'ORDER_NOT_RETURNED', target: 'rentalOrder' }]);
        await this.close(tx, order);
      }
      const staff = await tx.account.findUniqueOrThrow({ where: { id: scope.accountId }, select: { full_name: true } });
      return { id: inspection.id, status: inspection.status, etag: etagOf(inspection.version), decision: { kind, decidedBy: scope.accountId, decidedByName: staff.full_name, decidedAt: this.clock.now().toISOString() } };
    });
  }

  // R09: quá giờ trả cộng ân hạn G đã chốt trên đơn.
  async markOverdue(): Promise<number> {
    const now = this.clock.now();
    const due = await this.db.client.rentalOrder.findMany({ where: { status: 'IN_PROGRESS', return_at: { lt: now } }, select: { id: true } });
    let marked = 0;
    for (const { id } of due) {
      await this.db.run(async (tx) => {
        await this.db.lock('rental_order', [id]);
        const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id } });
        const { policy } = await this.policyOf(tx, id);
        if (order.status !== 'IN_PROGRESS' || now.getTime() - order.return_at.getTime() <= policy.G * 60_000) return;
        if (order.vehicle_id && (await vehicleRecovery(tx, order.vehicle_id, id))?.recoveredAt) return;
        const updated = await tx.rentalOrder.update({ where: { id }, data: { status: 'OVERDUE', version: { increment: 1 } } });
        await this.audit.record({ action: 'OVERDUE', entityType: 'RentalOrder', entityId: id, entityVersion: updated.version, fromState: order.status, toState: updated.status, branchId: order.return_branch_id, actorId: null, payload: { transition: 'R09' } });
        await this.settlement.notify(tx, order, 'ORDER_OVERDUE', 'Đơn đã quá giờ trả xe, phí trả trễ đang được tính. Vui lòng trả xe hoặc liên hệ cơ sở.');
        marked += 1;
      });
    }
    return marked;
  }

  // Hết thời gian giữ cọc: D09, hoặc D14 khi công nợ đã trả đủ; rồi R13. Đơn còn sự cố mở thì để lần quét sau.
  async closeDueDeposits(): Promise<number> {
    const now = this.clock.now();
    const due = await this.db.client.deposit.findMany({ where: { status: { in: ['HOLDBACK', 'DEBT'] }, holdback_until: { lte: now } }, select: { id: true, rental_order_id: true } });
    let closed = 0;
    for (const { id, rental_order_id } of due) {
      await this.db.run(async (tx) => {
        const { order, deposit } = await this.lockDeposit(tx, rental_order_id, id);
        if (await this.incidents.hasOpen(order.id)) return;
        if (deposit.status === 'HOLDBACK') await this.settlement.releaseHoldback(tx, order, id);
        else if (deposit.status === 'DEBT' && remainingDebt(deposit, deposit.payments) === 0) await this.settlement.clearDebt(tx, order, id);
        else return;
        await this.settleOrder(tx, order, null);
        closed += 1;
      });
    }
    return closed;
  }

  // D15, R13.
  async writeOff(scope: AccessScope, depositId: string, ifMatch: string | undefined, reason: string): Promise<void> {
    await this.db.run(async (tx) => {
      const found = await tx.deposit.findUnique({ where: { id: depositId }, select: { rental_order_id: true } });
      if (!found) throw problems.notFound('Không có khoản cọc');
      const { order, deposit } = await this.lockDeposit(tx, found.rental_order_id, depositId);
      if (!canAccessBranch(scope, order.return_branch_id)) throw problems.forbidden('Khoản cọc thuộc chi nhánh khác');
      assertIfMatch(ifMatch, deposit.version);
      const remaining = remainingDebt(deposit, deposit.payments);
      if (deposit.status !== 'DEBT' || remaining <= 0) throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "write-off" từ ${deposit.status}`);
      const errors = [];
      if (!deposit.holdback_until || deposit.holdback_until > this.clock.now()) errors.push({ code: 'DEBT_WITHIN_HOLD_PERIOD', target: 'deposit' });
      if (await this.incidents.hasOpen(order.id)) errors.push({ code: 'PENDING_INCIDENTS', target: 'rentalOrder' });
      if (errors.length > 0) throw problems.guardFailed('Chưa đủ điều kiện xóa nợ', errors);
      await this.settlement.writeOff(tx, order, depositId, remaining, scope.accountId, reason.trim());
      await this.settleOrder(tx, order, scope.accountId);
    });
  }

  private async lockDeposit(tx: Tx, rentalOrderId: string, depositId: string) {
    await this.db.lock('rental_order', [rentalOrderId]);
    await this.db.lock('deposit', [depositId]);
    const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id: rentalOrderId } });
    const deposit = await tx.deposit.findUniqueOrThrow({ where: { id: depositId }, include: { payments: true } });
    return { order, deposit };
  }

  // R13.
  private async settleOrder(tx: Tx, order: RentalOrder, actorId: string | null): Promise<void> {
    const settled = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: 'SETTLED', settled_at: this.clock.now(), version: { increment: 1 } } });
    await this.audit.record({ action: 'SETTLE', entityType: 'RentalOrder', entityId: order.id, entityVersion: settled.version, fromState: order.status, toState: settled.status, branchId: order.return_branch_id, actorId, payload: { transition: 'R13' } });
  }
}
