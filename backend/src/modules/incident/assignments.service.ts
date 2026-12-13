import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { pageWindow } from '../../platform/pagination';
import { problems } from '../../platform/problem';
import { specOf } from '../policy/parameters.registry';
import type { AssignmentPage, AssignmentView, CompleteAssignmentDto, CreateAssignmentDto, ListAssignmentsQuery } from './field.dto';

const SWEEP_MS = 60_000;
const NAME = { select: { account: { select: { full_name: true } } } } as const;

// Phân công (C-77) và cảnh báo sự cố quá hạn xác minh V (UC-29).
@Injectable()
export class AssignmentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Assignments');
  private sweeper: NodeJS.Timeout | undefined;

  constructor(@Inject(CONFIG) private readonly config: AppConfig, private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    this.sweeper = setInterval(() => void this.alertOverdue().catch((e: Error) => this.logger.error(`Hạn xác minh: ${e.message}`)), SWEEP_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  private view(targetType: 'INCIDENT' | 'SHIFT_HANDOVER', targetId: string, staffId: string, staffName: string, status: string, assignedAt: Date): AssignmentView {
    return { id: `${targetType}:${targetId}:${staffId}`, targetType, targetId, staffId, staffName, status, assignedAt: assignedAt.toISOString() };
  }

  // NVVH chỉ thấy việc của mình; quản lý thấy theo chi nhánh.
  async list(scope: AccessScope, query: ListAssignmentsQuery): Promise<AssignmentPage> {
    const own = scope.activeRole === 'NVVH' ? scope.accountId : query.assigneeId;
    const branch = branchFilter(scope);
    const client = this.db.client;
    const [incidents, handovers] = await Promise.all([
      client.incidentAssignment.findMany({ where: { ...(own && { staff_id: own }), ...(branch && { incident: { branch_id: branch } }) }, include: { staff: NAME } }),
      client.handoverAssignee.findMany({ where: { ...(own && { staff_id: own }), ...(branch && { handover: { from_shift: { branch_id: branch } } }) }, include: { staff: NAME, handover: { select: { status: true } } } }),
    ]);
    const all = [
      ...incidents.map((a) => this.view('INCIDENT', a.incident_id, a.staff_id, a.staff.account.full_name, a.status, a.assigned_at)),
      ...handovers.map((a) => this.view('SHIFT_HANDOVER', a.handover_id, a.staff_id, a.staff.account.full_name, ['ACKNOWLEDGED', 'RESOLVED'].includes(a.handover.status) ? 'DONE' : 'ASSIGNED', a.assigned_at)),
    ].filter((a) => !query.status || a.status === query.status).sort((a, b) => b.assignedAt.localeCompare(a.assignedAt) || a.id.localeCompare(b.id));
    const { page, pageSize, skip, take } = pageWindow(query);
    return { items: all.slice(skip, skip + take), meta: { total: all.length, page, pageSize } };
  }

  private async eligible(tx: Tx, staffId: string, branchId: string): Promise<string> {
    const staff = await tx.account.findFirst({
      where: { id: staffId, status: 'ACTIVE', staff: { role_assignments: { some: { revoked_at: null, branch_id: branchId, role: { name: 'NVVH' } } } } },
      select: { full_name: true },
    });
    if (!staff) throw problems.validation([{ field: 'staffId', code: 'NOT_ELIGIBLE' }]);
    return staff.full_name;
  }

  async create(scope: AccessScope, dto: CreateAssignmentDto): Promise<AssignmentView> {
    return this.db.run(async (tx) => {
      const incident = dto.targetType === 'INCIDENT';
      await this.db.lock(incident ? 'incident' : 'shift_handover', [dto.targetId]);
      const target = incident
        ? await tx.incident.findUnique({ where: { id: dto.targetId }, select: { branch_id: true, status: true } })
        : await tx.shiftHandover.findUnique({ where: { id: dto.targetId }, select: { status: true, from_shift: { select: { branch_id: true, staff_id: true } } } }).then((h) => h && { branch_id: h.from_shift.branch_id, status: h.status, submitter: h.from_shift.staff_id });
      if (!target) throw problems.validation([{ field: 'targetId', code: 'UNKNOWN' }]);
      if (!canAccessBranch(scope, target.branch_id)) throw problems.forbidden('Việc ngoài phạm vi');
      const open = incident ? !['CLOSED'].includes(target.status) : ['SUBMITTED', 'ESCALATED'].includes(target.status);
      if (!open) throw problems.conflict('INVALID_TRANSITION', 'Việc không còn cần phân công');
      if ('submitter' in target && target.submitter === dto.staffId) throw problems.validation([{ field: 'staffId', code: 'NOT_ELIGIBLE' }]);
      const name = await this.eligible(tx, dto.staffId, target.branch_id);
      const now = this.clock.now();
      const added = incident
        ? await tx.incidentAssignment.createMany({ skipDuplicates: true, data: { incident_id: dto.targetId, staff_id: dto.staffId, status: 'ASSIGNED', assigned_at: now } })
        : await tx.handoverAssignee.createMany({ skipDuplicates: true, data: { handover_id: dto.targetId, staff_id: dto.staffId, assigned_at: now } });
      if (!added.count) throw problems.conflict('ALREADY_ASSIGNED', 'Người này đã được phân công việc này');
      await this.audit.record({ action: 'ASSIGN', entityType: incident ? 'Incident' : 'ShiftHandover', entityId: dto.targetId, branchId: target.branch_id, payload: { staffId: dto.staffId } });
      await tx.notification.create({ data: {
        recipient_account_id: dto.staffId, notif_type: 'ASSIGNED', channel: 'IN_APP', ref_type: incident ? 'Incident' : 'ShiftHandover', ref_id: dto.targetId, sent_at: now,
        content: incident ? 'Bạn được phân công một việc về sự cố.' : 'Bạn được chỉ định nhận một bàn giao ca.',
      } });
      return this.view(dto.targetType, dto.targetId, dto.staffId, name, 'ASSIGNED', now);
    });
  }

  // TN-17: hoàn tất phương án đã duyệt; không đổi trạng thái sự cố. Bàn giao ca hoàn tất qua lệnh tiếp nhận.
  async complete(scope: AccessScope, id: string, dto: CompleteAssignmentDto): Promise<AssignmentView> {
    const [type, targetId, staffId] = id.split(':');
    if (type !== 'INCIDENT' || !targetId || !staffId || !/^[0-9a-f-]{36}$/i.test(targetId) || !/^[0-9a-f-]{36}$/i.test(staffId)) throw problems.notFound('Không có phân công');
    if (staffId.toLowerCase() !== scope.accountId) throw problems.forbidden('Chỉ người được phân công hoàn tất');
    return this.db.run(async (tx) => {
      await this.db.lock('incident', [targetId]);
      const key = { incident_id_staff_id: { incident_id: targetId, staff_id: staffId } };
      const row = await tx.incidentAssignment.findUnique({ where: key, include: { staff: NAME, incident: { select: { branch_id: true, status: true } } } });
      if (!row) throw problems.notFound('Không có phân công');
      if (row.status !== 'ASSIGNED') throw problems.conflict('INVALID_TRANSITION', 'Phân công đã hoàn tất');
      if (!['PROCESSED', 'DISPUTED', 'CLOSED'].includes(row.incident.status)) throw problems.conflict('INVALID_TRANSITION', 'Sự cố chưa được quyết định');
      await tx.incidentAssignment.update({ where: key, data: { status: 'DONE' } });
      await this.audit.record({ action: 'COMPLETE_ASSIGNMENT', entityType: 'Incident', entityId: targetId, branchId: row.incident.branch_id, payload: { staffId, note: dto.note?.trim() ?? null } });
      return this.view('INCIDENT', targetId, staffId, row.staff.account.full_name, 'DONE', row.assigned_at);
    });
  }

  // Sự cố chưa xác minh quá V giờ: báo quản lý một lần.
  async alertOverdue(): Promise<number> {
    const now = this.clock.now();
    const rows = await this.db.client.$queryRaw<{ id: string; branch: string }[]>`
      SELECT i.id::text AS id, i.branch_id::text AS branch FROM incident i
      WHERE i.status = 'RECORDED' AND i.recorded_at + interval '1 hour' * coalesce(fn_param('V', i.recorded_at)::float8, ${specOf('V')!.default}::float8) < ${now}
        AND NOT EXISTS (SELECT 1 FROM notification n WHERE n.notif_type = 'INCIDENT_VERIFY_OVERDUE' AND n.ref_id = i.id::text)`;
    for (const row of rows) {
      const managers = await this.db.client.roleAssignment.findMany({ where: { branch_id: row.branch, revoked_at: null, role: { name: 'BRANCH_MANAGER' } }, select: { staff_id: true } });
      await this.db.client.notification.createMany({ data: managers.map((m) => ({ recipient_account_id: m.staff_id, notif_type: 'INCIDENT_VERIFY_OVERDUE', channel: 'IN_APP' as const, ref_type: 'Incident', ref_id: row.id, sent_at: now, content: 'Sự cố quá hạn xác minh, cần phân công người xác minh.' })) });
    }
    return rows.length;
  }
}
