import { Injectable } from '@nestjs/common';
import { canAccessBranch, type AccessScope } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { problems } from '../../platform/problem';
import type { Tier } from '../ai/rp01';
import { vehicleRecovery } from '../fleet/vehicle-recovery';
import { closeLostRental } from '../rental/return-operations';
import { SettlementService } from '../finance/settlement.service';
import type { DecideIncidentDto, IncidentView } from './incident.dto';
import { IncidentService } from './incident.service';

// I04: ROM quyết định đề xuất; khấu trừ cọc theo D08, D13 hoặc để khoản phí chờ R12.
@Injectable()
export class IncidentDecisionService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService,
    private readonly incidents: IncidentService, private readonly settlement: SettlementService) {}

  async decide(scope: AccessScope, id: string, ifMatch: string | undefined, dto: DecideIncidentDto): Promise<IncidentView> {
    this.check(dto);
    return this.db.run(async (tx) => {
      const found = await tx.incident.findUnique({ where: { id }, select: { rental_order_id: true, vehicle_id: true } });
      if (!found) throw problems.notFound('Không có sự cố');
      const orderId = found.rental_order_id;
      if (orderId) await this.db.lock('rental_order', [orderId]);
      const depositId = orderId ? (await tx.deposit.findUnique({ where: { rental_order_id: orderId }, select: { id: true } }))?.id : undefined;
      if (depositId) await this.db.lock('deposit', [depositId]);
      await this.db.lock('vehicle', [found.vehicle_id]);
      await this.db.lock('incident', [id]);

      const row = await tx.incident.findUniqueOrThrow({ where: { id } });
      if (!canAccessBranch(scope, row.branch_id)) throw problems.forbidden('Sự cố ngoài phạm vi');
      // BR-S14
      if ([row.recorded_by_staff_id, row.verified_by_staff_id].includes(scope.accountId)) {
        throw problems.forbidden('Người ghi nhận hoặc xác minh không được quyết định sự cố này', 'CONFLICT_OF_DUTY');
      }
      assertIfMatch(ifMatch, row.version);
      if (row.status !== 'PROPOSAL') throw problems.conflict('INVALID_TRANSITION', 'Sự cố không còn chờ quyết định');

      const proposal = await tx.aiProposal.findFirstOrThrow({ where: { incident_id: id }, orderBy: [{ processed_at: 'desc' }, { id: 'desc' }] });
      const output = proposal.output as unknown as { baseline: Tier; ai: Tier | null };
      const base = output.ai ?? output.baseline;
      const decided = {
        ...(dto.unrecoverable && { unrecoverable: true }),
        severity: dto.severity ?? base.severity, priority: dto.priority ?? base.priority,
        action: dto.action?.trim() ?? base.suggestedAction, blocksOperation: dto.blocksOperation ?? base.blocksOperation,
        deductionAmount: dto.deductionAmount ?? 0,
      };
      const amount = decided.deductionAmount;
      const order = orderId ? await tx.rentalOrder.findUniqueOrThrow({ where: { id: orderId } }) : null;
      const deposit = depositId ? await tx.deposit.findUniqueOrThrow({ where: { id: depositId } }) : null;
      if (dto.unrecoverable) {
        const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: row.vehicle_id } });
        const suspension = order && await vehicleRecovery(tx, vehicle.id, order.id);
        if (row.incident_type !== 'VEHICLE_LOST' || !order || order.vehicle_id !== vehicle.id ||
            !['IN_PROGRESS', 'OVERDUE'].includes(order.status) || deposit?.status !== 'HELD' ||
            !['OUT_OF_SERVICE', 'RETIRED'].includes(vehicle.status) || suspension?.incidentId?.toLowerCase() !== row.id || suspension.recoveredAt) {
          throw problems.guardFailed('Cần đúng sự cố mất xe đã ngưng khai thác trên lượt thuê hiện tại và chưa thu hồi', [{ code: 'NOT_ELIGIBLE', target: 'unrecoverable' }]);
        }
      }
      if (amount > 0) {
        if (!order) throw problems.guardFailed('Sự cố không gắn đơn thuê nên không khấu trừ được', [{ code: 'NO_RENTAL_ORDER', target: 'deductionAmount' }]);
        if (!deposit || !['HELD', 'HOLDBACK', 'DEBT'].includes(deposit.status)) {
          throw problems.guardFailed('Đơn không còn khoản cọc để khấu trừ', [{ code: 'DEPOSIT_NOT_AVAILABLE', target: 'deposit' }]);
        }
      }

      const now = this.clock.now();
      const updated = await tx.incident.update({ where: { id }, data: {
        status: 'PROCESSED', severity: decided.severity, priority: decided.priority, resolution_plan: decided.action,
        approved_by_staff_id: scope.accountId, approved_at: now, processed_at: now, version: { increment: 1 },
      } });
      await tx.aiProposal.update({ where: { id: proposal.id }, data: { decision: dto.decision, decided_by_staff_id: scope.accountId, decided_at: now } });
      await this.audit.record({
        action: 'DECIDE', entityType: 'Incident', entityId: id, entityVersion: updated.version, branchId: row.branch_id,
        fromState: row.status, toState: updated.status,
        payload: { transition: 'I04', decision: dto.decision, reason: dto.reason?.trim() ?? null, proposalId: proposal.id, ...decided },
      });
      if (row.verified_by_staff_id) {
        await tx.incidentAssignment.createMany({ skipDuplicates: true, data: { incident_id: id, staff_id: row.verified_by_staff_id, status: 'ASSIGNED', assigned_at: now } });
      }
      if (order) await this.money(tx, order.id, id, amount, deposit);
      if (order && dto.unrecoverable) {
        const lost = await tx.vehicle.update({ where: { id: row.vehicle_id }, data: { version: { increment: 1 } } });
        await this.audit.record({ action: 'CONFIRM_LOSS', entityType: 'Vehicle', entityId: lost.id, entityVersion: lost.version,
          branchId: row.branch_id, fromState: lost.status, toState: lost.status, payload: { incidentId: row.id, rentalOrderId: order.id } });
        await closeLostRental(tx, order, id, row.occurred_at, this.audit, this.settlement, await this.incidents.hasOpen(order.id));
      }
      if (order) {
        const content = dto.customerMessage?.trim()
          || `Sự cố đã được xử lý${amount ? `, khoản khấu trừ ${amount.toLocaleString('vi-VN')} đ` : ''}.`;
        await tx.notification.create({ data: { recipient_account_id: order.customer_id, notif_type: 'INCIDENT_RESULT', channel: 'IN_APP', ref_type: 'Incident', ref_id: id, sent_at: now, content } });
      }
      return this.incidents.detail(scope, id);
    });
  }

  private async money(tx: Tx, orderId: string, incidentId: string, amount: number, deposit: { id: string; status: string } | null): Promise<void> {
    const settled = deposit?.status === 'HOLDBACK' || deposit?.status === 'DEBT';
    if (amount > 0) {
      // Cọc còn HELD thì khoản phí chờ R12 trừ cùng các khoản khác.
      await tx.orderCharge.create({ data: { rental_order_id: orderId, incident_id: incidentId, charge_type: 'INCIDENT', amount, status: settled ? 'APPLIED' : 'PENDING', created_at: this.clock.now() } });
    }
    if (settled) await this.settlement.applyIncident(tx, orderId, amount, await this.incidents.hasOpen(orderId));
    if (amount > 0 || settled) await tx.rentalOrder.update({ where: { id: orderId }, data: { version: { increment: 1 } } });
  }

  private check(dto: DecideIncidentDto): void {
    const errors: { field: string; code: string }[] = [];
    if (dto.unrecoverable && (dto.decision !== 'ADJUST' || dto.blocksOperation !== true)) {
      errors.push({ field: 'unrecoverable', code: 'NOT_ALLOWED' });
    }
    if (dto.decision === 'APPROVE') {
      // Phê duyệt là giữ nguyên đề xuất; không lặng lẽ bỏ qua số tiền hay phương án gửi kèm.
      for (const field of ['severity', 'priority', 'action', 'blocksOperation', 'deductionAmount', 'reason'] as const) {
        if (dto[field] !== undefined) errors.push({ field, code: 'NOT_ALLOWED' });
      }
    } else {
      if ((dto.reason?.trim().length ?? 0) < 3) errors.push({ field: 'reason', code: dto.reason ? 'TOO_SHORT' : 'REQUIRED' });
      if (dto.action !== undefined && !dto.action.trim()) errors.push({ field: 'action', code: 'REQUIRED' });
      if (dto.decision === 'REJECT') {
        for (const field of ['action', 'severity', 'priority'] as const) if (dto[field] === undefined) errors.push({ field, code: 'REQUIRED' });
      }
    }
    if (errors.length) throw problems.validation(errors);
  }
}
