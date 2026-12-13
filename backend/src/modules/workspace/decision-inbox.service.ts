import { periodicDue } from '../maintenance/periodic';
import { Injectable } from '@nestjs/common';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { pageWindow } from '../../platform/pagination';
import { problems } from '../../platform/problem';
import { Rp01Service } from '../ai/rp01.service';
import { remainingDebt } from '../finance/pending-refund';
import { OPEN_INCIDENT_STATES } from '../incident/incident.states';
import { CUSTOMER_ITEM } from '../inspection/inspection.service';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { INBOX_TYPES, type InboxItem, type InboxPage, type InboxQuery, type InboxType } from './workspace.dto';

const LABELS: Record<InboxType, string> = {
  PENDING_APPROVAL: 'Đơn chờ duyệt', AI_PROPOSAL: 'Đề xuất phương án sự cố', DISPUTE: 'Khiếu nại',
  MAINTENANCE_FLAG: 'Quyết định bảo dưỡng', INSPECTION_OBJECTION: 'Biên bản bị phản đối', OVERDUE_DEBT: 'Công nợ quá hạn',
};
const RANK: Record<string, number> = { MOST_URGENT: 0, URGENT: 1, NOT_URGENT: 2, NO_ACTION: 3 };

// Việc cần quản lý quyết định, suy ra từ trạng thái bản ghi. Bàn giao ca không vào hộp thư.
@Injectable()
export class DecisionInboxService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly rp01: Rp01Service, private readonly maintenance: MaintenanceService) {}

  async list(scope: AccessScope, query: InboxQuery): Promise<InboxPage> {
    if (query.branchId && !canAccessBranch(scope, query.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const types = query.type?.split(',').filter(Boolean) ?? [];
    if (types.some((t) => !(INBOX_TYPES as readonly string[]).includes(t))) throw problems.validation([{ field: 'type', code: 'INVALID_VALUE' }]);

    const items = await this.collect(scope, query.branchId ?? branchFilter(scope));
    const countsByType: Partial<Record<InboxType, number>> = {};
    for (const item of items) countsByType[item.type] = (countsByType[item.type] ?? 0) + 1;
    const shown = items.filter((i) => types.length === 0 || types.includes(i.type))
      .sort((a, b) => (RANK[a.priority] ?? 4) - (RANK[b.priority] ?? 4) || a.sentAt.localeCompare(b.sentAt) || a.entityId.localeCompare(b.entityId));
    const { page, pageSize, skip, take } = pageWindow(query);
    return { items: shown.slice(skip, skip + take), meta: { total: shown.length, page, pageSize, totalPending: items.length, countsByType } };
  }

  private async collect(scope: AccessScope, branch: string | { in: string[] } | undefined): Promise<InboxItem[]> {
    const item = (type: InboxType, entityType: string, entityId: string, branchId: string, summary: string, priority: string, sentAt: Date): InboxItem =>
      ({ type, entityType, entityId, branchId, typeLabel: LABELS[type], summary, priority, sentAt: sentAt.toISOString() });
    const client = this.db.client;

    const [orders, incidents, inspections, deposits, chains, due] = await Promise.all([
      client.rentalOrder.findMany({ where: { status: 'PENDING_APPROVAL', ...(branch && { pickup_branch_id: branch }) }, include: { model: true } }),
      client.incident.findMany({ where: { status: { in: ['PROPOSAL', 'DISPUTED'] }, ...(branch && { branch_id: branch }) }, include: { complaints: { orderBy: { submitted_at: 'desc' }, take: 1 }, vehicle: { select: { plate_number: true } } } }),
      client.inspection.findMany({ where: { inspection_type: 'RETURN', status: 'RECORDED', items: { some: { item_code: CUSTOMER_ITEM, result: 'ESCALATED' } }, ...(branch && { rental_order: { return_branch_id: branch } }) }, include: { rental_order: true, vehicle: { select: { plate_number: true } } } }),
      client.deposit.findMany({ where: { status: 'DEBT', holdback_until: { lte: this.clock.now() }, rental_order: { ...(branch && { return_branch_id: branch }), incidents: { none: { status: { in: [...OPEN_INCIDENT_STATES] } } } } }, include: { rental_order: true, payments: true } }),
      this.maintenance.pendingDecisions(branch),
      periodicDue(client, { branch }),
    ]);
    // Vừa nhắc nợ thì ẩn mục bảy ngày [PROPOSED].
    const reminded = new Set((await client.auditEvent.findMany({ where: { entity_type: 'Deposit', action: 'REMIND_DEBT', entity_id: { in: deposits.map((d) => d.id) }, occurred_at: { gt: new Date(this.clock.now().getTime() - 7 * 86400_000) } }, select: { entity_id: true } })).map((e) => e.entity_id));
    const proposals = await this.rp01.latest(incidents.filter((i) => i.status === 'PROPOSAL').map((i) => i.id));

    return [
      ...orders.map((o) => item('PENDING_APPROVAL', 'RentalOrder', o.id, o.pickup_branch_id, `Đơn chờ duyệt, mẫu ${o.model.brand} ${o.model.model_name}`, 'URGENT', o.created_at)),
      ...incidents.map((i) => (i.status === 'PROPOSAL'
        ? item('AI_PROPOSAL', 'Incident', i.id, i.branch_id, `Đề xuất phương án sự cố xe ${i.vehicle.plate_number}`, proposals.get(i.id)?.effective.priority ?? 'URGENT', i.verified_at ?? i.recorded_at)
        : item('DISPUTE', 'Incident', i.id, i.branch_id, `Khách khiếu nại kết quả sự cố xe ${i.vehicle.plate_number}`, 'URGENT', i.complaints[0]?.submitted_at ?? i.recorded_at))),
      ...inspections.map((i) => item('INSPECTION_OBJECTION', 'Inspection', i.id, i.rental_order.return_branch_id, `Biên bản nhận lại xe ${i.vehicle.plate_number} bị khách phản đối`, 'URGENT', i.recorded_at ?? i.started_at)),
      ...deposits.filter((d) => !reminded.has(d.id) && remainingDebt(d, d.payments) > 0).map((d) => item('OVERDUE_DEBT', 'Deposit', d.id, d.rental_order.return_branch_id, `Công nợ ${remainingDebt(d, d.payments).toLocaleString('vi-VN')} đ quá thời hạn giữ cọc`, 'NOT_URGENT', d.holdback_until!)),
      ...due.map((v) => ({ ...item('MAINTENANCE_FLAG', 'Vehicle', v.id, v.branchId, `Xe ${v.plate} đến hạn bảo dưỡng sau ${v.km.toLocaleString('vi-VN')} km`, 'URGENT', v.since), flagKind: 'DUE' as const })),
      ...chains.map((c) => ({ ...item('MAINTENANCE_FLAG', 'MaintenanceOrder', c.id, c.branchId, `Xe ${c.plate} có ${c.consecutive} lệnh bảo dưỡng liên tiếp`, 'URGENT', c.openedAt), flagKind: 'CONSECUTIVE' as const })),
    ];
  }
}
