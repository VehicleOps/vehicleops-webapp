import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Incident } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { SettlementService } from '../finance/settlement.service';
import type { DisputeIncidentDto, IncidentView, ResolveDisputeDto } from './incident.dto';
import { IncidentService } from './incident.service';

const SWEEP_MS = 3600_000;

// I05 đến I07: khiếu nại, giải quyết khiếu nại, đóng sự cố.
@Injectable()
export class IncidentDisputeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Disputes');
  private sweeper: NodeJS.Timeout | undefined;

  constructor(@Inject(CONFIG) private readonly config: AppConfig, private readonly db: Database, private readonly clock: Clock,
    private readonly audit: AuditService, private readonly incidents: IncidentService, private readonly settlement: SettlementService) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    this.sweeper = setInterval(() => void this.closeExpired().catch((e: Error) => this.logger.error(`Hạn khiếu nại: ${e.message}`)), SWEEP_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  // Khóa theo thứ tự toàn cục (đơn, cọc, sự cố) rồi đọc lại.
  private async locked(tx: Tx, id: string) {
    const found = await tx.incident.findUnique({ where: { id }, select: { rental_order_id: true } });
    if (!found) throw problems.notFound('Không có sự cố');
    const orderId = found.rental_order_id;
    if (orderId) await this.db.lock('rental_order', [orderId]);
    const depositId = orderId ? (await tx.deposit.findUnique({ where: { rental_order_id: orderId }, select: { id: true } }))?.id : undefined;
    if (depositId) await this.db.lock('deposit', [depositId]);
    await this.db.lock('incident', [id]);
    const row = await tx.incident.findUniqueOrThrow({ where: { id } });
    const order = orderId ? await tx.rentalOrder.findUniqueOrThrow({ where: { id: orderId } }) : null;
    return { row, order };
  }

  private async move(row: Incident, to: string, action: string, payload: Record<string, unknown>, actorId?: null): Promise<void> {
    const updated = await this.db.client.incident.update({ where: { id: row.id }, data: { status: to, version: { increment: 1 } } });
    await this.audit.record({ action, entityType: 'Incident', entityId: row.id, entityVersion: updated.version, branchId: row.branch_id, fromState: row.status, toState: to, ...(actorId === null && { actorId }), payload });
  }

  private assertOwner(scope: AccessScope, customerId: string | undefined, row: Incident, ifMatch: string | undefined, command: string): void {
    if (customerId !== scope.customerId) throw problems.forbidden('Sự cố ngoài phạm vi');
    assertIfMatch(ifMatch, row.version);
    if (row.status !== 'PROCESSED') throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "${command}" từ ${row.status}`);
  }

  // I07 do khách.
  async accept(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<IncidentView> {
    return this.db.run(async (tx) => {
      const { row, order } = await this.locked(tx, id);
      this.assertOwner(scope, order?.customer_id, row, ifMatch, 'accept');
      await this.move(row, 'CLOSED', 'ACCEPT', { transition: 'I07' });
      return this.incidents.detail(scope, id);
    });
  }

  // I05: trong K ngày kể từ lúc khách được thông báo kết quả; mỗi kết quả một lần.
  async dispute(scope: AccessScope, id: string, ifMatch: string | undefined, dto: DisputeIncidentDto, photos: Map<string, string>): Promise<IncidentView> {
    const reason = dto.reason.trim();
    if (reason.length < 5) throw problems.validation([{ field: 'reason', code: 'TOO_SHORT' }]);
    if ((dto.photoFileIds?.length ?? 0) !== photos.size) throw problems.validation([{ field: 'photoFileIds', code: 'INVALID_VALUE' }]);
    return this.db.run(async (tx) => {
      const { row, order } = await this.locked(tx, id);
      this.assertOwner(scope, order?.customer_id, row, ifMatch, 'disputes');
      const now = this.clock.now();
      const deadline = (await this.incidents.disputeDeadlines([id])).get(id);
      if (!deadline || now > deadline) throw problems.guardFailed('Đã hết hạn khiếu nại', [{ code: 'DISPUTE_WINDOW_EXPIRED', target: 'incident' }]);
      await this.incidents.attach(tx, scope, id, dto.photoFileIds, photos);
      const complaint = await tx.complaint.create({ data: { customer_id: order!.customer_id, incident_id: id, content: reason, submitted_at: now } });
      await this.move(row, 'DISPUTED', 'DISPUTE', { transition: 'I05', complaintId: complaint.id, photoFileIds: dto.photoFileIds ?? [] });
      const managers = await tx.roleAssignment.findMany({ where: { branch_id: row.branch_id, revoked_at: null, role: { name: 'BRANCH_MANAGER' } }, select: { staff_id: true } });
      await tx.notification.createMany({ data: managers.map((m) => ({ recipient_account_id: m.staff_id, notif_type: 'INCIDENT_DISPUTED', channel: 'IN_APP' as const, ref_type: 'Incident', ref_id: id, sent_at: now, content: 'Có khiếu nại mới về kết quả xử lý sự cố.' })) });
      return this.incidents.detail(scope, id);
    });
  }

  // I06: quyết định cuối cùng; chỉ được giữ nguyên hoặc giảm.
  async resolve(scope: AccessScope, id: string, ifMatch: string | undefined, dto: ResolveDisputeDto): Promise<IncidentView> {
    const adjust = dto.outcome === 'ADJUST';
    if (adjust && dto.newAmount === undefined) throw problems.validation([{ field: 'newAmount', code: 'REQUIRED' }]);
    if (!adjust && dto.newAmount !== undefined) throw problems.validation([{ field: 'newAmount', code: 'NOT_ALLOWED' }]);
    return this.db.run(async (tx) => {
      const { row, order } = await this.locked(tx, id);
      if (!canAccessBranch(scope, row.branch_id)) throw problems.forbidden('Sự cố ngoài phạm vi');
      // BR-S14
      if ([row.recorded_by_staff_id, row.verified_by_staff_id].includes(scope.accountId)) {
        throw problems.forbidden('Người ghi nhận hoặc xác minh không được giải quyết khiếu nại này', 'CONFLICT_OF_DUTY');
      }
      assertIfMatch(ifMatch, row.version);
      if (row.status !== 'DISPUTED' || !order) throw problems.conflict('INVALID_TRANSITION', 'Sự cố không còn chờ giải quyết khiếu nại');
      const charge = await tx.orderCharge.findFirst({ where: { incident_id: id, charge_type: 'INCIDENT' }, orderBy: { created_at: 'desc' } });
      const old = Number(charge?.amount ?? 0);
      const amount = dto.newAmount ?? old;
      if (amount > old) throw problems.guardFailed('Quyết định khiếu nại chỉ được giảm khoản khấu trừ', [{ code: 'AMOUNT_INCREASE_NOT_ALLOWED', target: 'newAmount' }]);
      const reduction = old - amount;
      if (reduction > 0) {
        if (charge!.status === 'PAID') throw problems.guardFailed('Khoản phí đã thu trực tiếp, chưa hoàn được tại đây', [{ code: 'CHARGE_ALREADY_PAID', target: 'newAmount' }]);
        await tx.orderCharge.update({ where: { id: charge!.id }, data: { amount } });
      }

      const now = this.clock.now();
      const message = dto.customerMessage?.trim() || (reduction > 0 ? 'Sau khi xem xét, khoản khấu trừ đã được điều chỉnh.' : 'Sau khi xem xét, kết quả xử lý được giữ nguyên.');
      await tx.complaint.updateMany({ where: { incident_id: id, decided_at: null }, data: { decision: dto.outcome, decided_at: now, resolved_by_staff_id: scope.accountId } });
      await this.move(row, 'CLOSED', 'RESOLVE', { transition: 'I06', outcome: dto.outcome, previousAmount: old, newAmount: amount, response: message });
      // Khoản phí còn chờ R12 thì chỉ sửa số tiền; đã trừ vào cọc thì tính lại cọc.
      if (charge?.status !== 'PENDING') await this.settlement.applyDispute(tx, order.id, reduction, await this.incidents.hasOpen(order.id));
      await tx.rentalOrder.update({ where: { id: order.id }, data: { version: { increment: 1 } } });
      await tx.notification.create({ data: { recipient_account_id: order.customer_id, notif_type: 'DISPUTE_RESULT', channel: 'IN_APP', ref_type: 'Incident', ref_id: id, sent_at: now, content: message } });
      return this.incidents.detail(scope, id);
    });
  }

  // I07 do Hệ thống: hết K ngày không có khiếu nại. Sự cố không gắn đơn thì không có người khiếu nại, đóng theo K hiện hành.
  async closeExpired(): Promise<number> {
    const processed = await this.db.client.incident.findMany({ where: { status: 'PROCESSED' }, select: { id: true } });
    const deadlines = await this.incidents.disputeDeadlines(processed.map((p) => p.id));
    const now = this.clock.now();
    let closed = 0;
    for (const [id, deadline] of deadlines) {
      if (deadline >= now) continue;
      await this.db.run(async (tx) => {
        const { row } = await this.locked(tx, id);
        if (row.status !== 'PROCESSED') return;
        await this.move(row, 'CLOSED', 'CLOSE', { transition: 'I07' }, null);
        closed += 1;
      });
    }
    return closed;
  }
}
