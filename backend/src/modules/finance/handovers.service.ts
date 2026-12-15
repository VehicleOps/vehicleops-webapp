import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Prisma, Shift } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { pageWindow } from '../../platform/pagination';
import { problems } from '../../platform/problem';
import { startOfVnDay, vnDateOf } from '../../platform/vn-date';
import { assertHandoverReady, cashTotals } from './shifts.service';
import { specOf } from '../policy/parameters.registry';
import type {
  CreateHandoverDto, DiscrepancyDto, HandoverPage, HandoverSummary, HandoverView, ListHandoversQuery, ReportDiscrepanciesDto, ResolveHandoverDto, UpdateHandoverDto,
} from './handovers.dto';

const SWEEP_MS = 60_000;
const STATES = ['DRAFT', 'SUBMITTED', 'DISCREPANCY', 'ESCALATED', 'ACKNOWLEDGED', 'RESOLVED'];
const ACTIVE = ['DRAFT', 'SUBMITTED', 'DISCREPANCY', 'ESCALATED'];
const NAME = { select: { account: { select: { full_name: true } } } } as const;
const INCLUDE = {
  from_shift: { include: { branch: true, staff: NAME } },
  acknowledged_by: NAME,
  resolved_by: NAME,
  assignees: { include: { staff: NAME }, orderBy: { assigned_at: 'desc' } },
} satisfies Prisma.ShiftHandoverInclude;
type Row = Prisma.ShiftHandoverGetPayload<{ include: typeof INCLUDE }>;
type Stored = HandoverSummary & { cashInDrawer?: number; cashRevision?: number };
interface Notes {
  items?: DiscrepancyDto[];
  reportedByName?: string;
  responsiblePersonName?: string;
}

const vnTimeOf = (d: Date): string => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(11, 16);

// Bàn giao ca H01 đến H07. Tóm tắt tổng hợp từ dữ liệu gốc (BR-S20); tiền kiểm đếm lưu cùng tóm tắt.
@Injectable()
export class HandoversService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Handovers');
  private sweeper: NodeJS.Timeout | undefined;

  constructor(@Inject(CONFIG) private readonly config: AppConfig, private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    this.sweeper = setInterval(() => void this.escalateOverdue().catch((e: Error) => this.logger.error(`Hạn bàn giao ca: ${e.message}`)), SWEEP_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  private async summary(branchId: string, shiftId: string): Promise<Stored> {
    const client = this.db.client;
    const [cash, open, pickups, vehicles, incidents] = await Promise.all([
      cashTotals(client, shiftId),
      client.rentalOrder.findMany({ where: { status: { in: ['IN_PROGRESS', 'OVERDUE'] }, return_branch_id: branchId }, select: { id: true }, orderBy: { return_at: 'asc' } }),
      client.rentalOrder.findMany({ where: { status: 'CONFIRMED', pickup_branch_id: branchId }, select: { id: true }, orderBy: { pickup_at: 'asc' } }),
      client.vehicle.findMany({ where: { managing_branch_id: branchId, status: { notIn: ['RETIRED', 'IN_USE'] } }, select: { id: true, status: true }, orderBy: { plate_number: 'asc' } }),
      client.incident.findMany({ where: { branch_id: branchId, status: { not: 'CLOSED' } }, select: { id: true }, orderBy: { recorded_at: 'asc' } }),
    ]);
    return {
      cashCollected: cash?.net ?? 0, cashBalance: cash?.balance ?? 0, cashRevision: cash?.revision ?? 0,
      openOrders: open.map((o) => o.id), pendingPickups: pickups.map((o) => o.id),
      vehiclesAtBranch: vehicles.map((v) => ({ id: v.id, status: v.status })), openIncidents: incidents.map((i) => i.id),
    };
  }

  // Phiên bản nháp gồm cả các biến động két kể từ lần lưu gần nhất. GET không ghi vào CSDL.
  private async refreshDraft(row: Row): Promise<Row> {
    if (row.status !== 'DRAFT') return row;
    const stored = row.summary as unknown as Stored;
    const summary = await this.summary(row.from_shift.branch_id, row.from_shift_id);
    const changes = (summary.cashRevision ?? 0) - (stored.cashRevision ?? 0);
    if (!changes && stored.cashInDrawer !== undefined) summary.cashInDrawer = stored.cashInDrawer;
    return { ...row, version: row.version + changes, summary: summary as unknown as Prisma.JsonValue };
  }

  private async deadlines(ids: string[]): Promise<Map<string, Date>> {
    if (!ids.length) return new Map();
    const rows = await this.db.client.$queryRaw<{ id: string; deadline: Date }[]>`
      SELECT id::text AS id, submitted_at + interval '1 minute' * coalesce(fn_param('HANDOVER_ACK_MINUTES', submitted_at)::float8, ${specOf('HANDOVER_ACK_MINUTES')!.default}::float8) AS deadline
      FROM shift_handover WHERE id = ANY(${ids}::uuid[]) AND status <> 'DRAFT'`;
    return new Map(rows.map((r) => [r.id, r.deadline]));
  }

  private async views(scope: AccessScope, rows: Row[]): Promise<HandoverView[]> {
    const ids = rows.map((r) => r.id);
    const [deadlines, events] = await Promise.all([
      this.deadlines(ids),
      this.db.client.auditEvent.findMany({ where: { entity_type: 'ShiftHandover', entity_id: { in: ids }, action: { in: ['REPORT_DISCREPANCY', 'RESOLVE'] } }, select: { entity_id: true, payload: true } }),
    ]);
    const current = await Promise.all(rows.map((row) => this.refreshDraft(row)));
    return current.map((row) => {
      const notes = Object.assign({}, ...events.filter((e) => e.entity_id === row.id).map((e) => e.payload as Notes)) as Notes;
      const { cashInDrawer, ...summary } = row.summary as unknown as Stored;
      delete summary.cashRevision;
      const shift = row.from_shift;
      const submitter = shift.staff_id;
      const receiver = row.acknowledged_by?.account.full_name;
      const waiting = row.status === 'SUBMITTED' && scope.activeRole === 'NVVH' && submitter !== scope.accountId;
      const allowed = row.status === 'DRAFT' && submitter === scope.accountId ? ['submit', 'edit']
        : waiting ? ['acknowledge', 'discrepancies']
          : (row.status === 'DISCREPANCY' || row.status === 'ESCALATED') && scope.activeRole === 'ROM' ? ['resolve'] : [];
      const items = notes.items ?? [];
      return {
        id: row.id, branchId: shift.branch_id, branchName: shift.branch.name, submittedBy: submitter, submittedByName: shift.staff.account.full_name,
        status: row.status, version: row.version, notes: row.handover_note ?? '', createdAt: row.submitted_at.toISOString(),
        submittedAt: row.status === 'DRAFT' ? null : row.submitted_at.toISOString(), deadlineAt: deadlines.get(row.id)?.toISOString() ?? null,
        shift: { id: shift.id, date: vnDateOf(shift.started_at), startTime: vnTimeOf(shift.started_at), endTime: shift.ended_at ? vnTimeOf(shift.ended_at) : '' },
        summary, ...(cashInDrawer !== undefined && { cashInDrawer }),
        discrepancies: items,
        comparison: items.map((x) => {
          const declared = x.type === 'CASH' ? (cashInDrawer ?? summary.cashBalance ?? summary.cashCollected) : null;
          const counted = x.countedValue ?? null;
          return { type: x.type, description: x.description, declaredValue: declared, countedValue: counted, difference: declared !== null && counted !== null ? counted - declared : null, photoFileIds: [] };
        }),
        ...(row.acknowledged_by_staff_id && { ackBy: row.acknowledged_by_staff_id, ackByName: receiver, receiverName: receiver }),
        ...(row.assignees[0] && { assigneeName: row.assignees[0].staff.account.full_name, receiverName: receiver ?? row.assignees[0].staff.account.full_name }),
        ...(notes.reportedByName && { reportedByName: notes.reportedByName }), ...(notes.responsiblePersonName && { responsiblePersonName: notes.responsiblePersonName }),
        ...(row.resolved_by && { resolvedByName: row.resolved_by.account.full_name }), ...(row.resolution_note && { resolution: row.resolution_note }),
        allowedActions: allowed,
      };
    });
  }

  private async load(scope: AccessScope, id: string): Promise<Row> {
    const row = await this.db.client.shiftHandover.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw problems.notFound('Không có bàn giao');
    if (!canAccessBranch(scope, row.from_shift.branch_id)) throw problems.forbidden('Bàn giao ngoài phạm vi');
    return row;
  }

  async detail(scope: AccessScope, id: string): Promise<HandoverView> {
    return (await this.views(scope, [await this.load(scope, id)]))[0]!;
  }

  async list(scope: AccessScope, query: ListHandoversQuery): Promise<HandoverPage> {
    if (query.branchId && !canAccessBranch(scope, query.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const statuses = query.status?.split(',').filter(Boolean) ?? [];
    if (statuses.some((s) => !STATES.includes(s))) throw problems.validation([{ field: 'status', code: 'INVALID_VALUE' }]);
    const branch = query.branchId ?? branchFilter(scope);
    const day = query.date ? startOfVnDay(query.date) : undefined;
    const where: Prisma.ShiftHandoverWhereInput = {
      ...(branch && { from_shift: { branch_id: branch } }),
      AND: [statuses.length ? { status: { in: statuses } } : {}, query.scope === 'current' ? { status: { in: ACTIVE } } : {}],
      ...(day && { submitted_at: { gte: day, lt: new Date(day.getTime() + 86400_000) } }),
    };
    const { page, pageSize, skip, take } = pageWindow(query);
    const [rows, total] = await Promise.all([
      this.db.client.shiftHandover.findMany({ where, include: INCLUDE, orderBy: [{ submitted_at: 'desc' }, { id: 'desc' }], skip, take }),
      this.db.client.shiftHandover.count({ where }),
    ]);
    return { items: await this.views(scope, rows), meta: { total, page, pageSize } };
  }

  // H01: ca đang mở, hoặc ca vừa kết thúc trong ngày mà chưa bàn giao.
  async create(scope: AccessScope, dto: CreateHandoverDto): Promise<HandoverView> {
    return this.db.run(async (tx) => {
      await this.db.lock('account', [scope.accountId]);
      const now = this.clock.now();
      const shift = await tx.shift.findFirst({
        where: { staff_id: scope.accountId, branch_id: { in: scope.branchIds }, started_at: { lte: now }, OR: [{ ended_at: null }, { ended_at: { gt: new Date(now.getTime() - 86400_000) } }] },
        orderBy: { started_at: 'desc' },
      });
      if (!shift) throw problems.guardFailed('Không có ca để bàn giao', [{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
      await this.db.lock('shift', [shift.id]);
      if (await tx.shiftHandover.findUnique({ where: { from_shift_id: shift.id } })) {
        throw problems.guardFailed('Ca đã có biên bản bàn giao', [{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
      }
      await this.checkIncoming(tx, shift);
      const created = await tx.shiftHandover.create({
        data: { from_shift_id: shift.id, status: 'DRAFT', handover_note: dto.notes?.trim() || null, summary: (await this.summary(shift.branch_id, shift.id)) as unknown as Prisma.InputJsonValue, submitted_at: now },
      });
      await this.audit.record({ action: 'CREATE', entityType: 'ShiftHandover', entityId: created.id, entityVersion: 1, toState: 'DRAFT', branchId: shift.branch_id, payload: { transition: 'H01' } });
      return this.detail(scope, created.id);
    });
  }

  private async checkIncoming(tx: Tx, shift: Shift) {
    // Két đã mở độc lập không nhận thêm tiền từ ca khác trong cùng chi nhánh.
    if (!await tx.cashFloat.findUnique({ where: { shift_id: shift.id }, select: { id: true } })) {
      await assertHandoverReady(tx, shift);
    }
  }

  private async locked(scope: AccessScope, id: string, ifMatch: string | undefined, command: string, from: string[]): Promise<Row> {
    await this.db.lock('shift_handover', [id]);
    const stored = await this.load(scope, id);
    if (stored.status === 'DRAFT') await this.db.lock('shift', [stored.from_shift_id]);
    const row = await this.refreshDraft(stored);
    assertIfMatch(ifMatch, row.version);
    if (!from.includes(row.status)) throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "${command}" từ ${row.status}`);
    return row;
  }

  private async save(row: Row, data: Prisma.ShiftHandoverUncheckedUpdateInput, action: string, payload: Record<string, unknown>, actorId?: null): Promise<void> {
    const updated = await this.db.client.shiftHandover.update({ where: { id: row.id }, data: { ...data, version: row.version + 1 } });
    await this.audit.record({ action, entityType: 'ShiftHandover', entityId: row.id, entityVersion: updated.version, fromState: row.status, toState: updated.status, branchId: row.from_shift.branch_id, ...(actorId === null && { actorId }), payload });
  }

  private assertSubmitter(scope: AccessScope, row: Row): void {
    if (row.from_shift.staff_id !== scope.accountId) throw problems.forbidden('Chỉ người lập bàn giao thực hiện được');
  }

  async update(scope: AccessScope, id: string, ifMatch: string | undefined, dto: UpdateHandoverDto): Promise<HandoverView> {
    return this.db.run(async () => {
      const row = await this.locked(scope, id, ifMatch, 'edit', ['DRAFT']);
      this.assertSubmitter(scope, row);
      await this.save(row, {
        ...(dto.notes !== undefined && { handover_note: dto.notes.trim() || null }),
        summary: { ...(row.summary as object), ...(dto.cashInDrawer !== undefined && { cashInDrawer: dto.cashInDrawer }) },
      }, 'EDIT', {});
      return this.detail(scope, id);
    });
  }

  // H02: chốt tóm tắt tại lúc gửi.
  async submit(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<HandoverView> {
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'submit', ['DRAFT']);
      this.assertSubmitter(scope, row);
      await this.checkIncoming(tx, row.from_shift);
      const summary = row.summary;
      await this.save(row, { status: 'SUBMITTED', submitted_at: this.clock.now(), summary: summary as unknown as Prisma.InputJsonValue }, 'SUBMIT', { transition: 'H02' });
      await this.notify(tx, row, 'NVVH', 'HANDOVER_SUBMITTED', 'Có bàn giao ca cần tiếp nhận.');
      return this.detail(scope, id);
    });
  }

  private async notify(tx: Tx, row: Row, role: 'NVVH' | 'BRANCH_MANAGER', type: string, content: string): Promise<void> {
    const people = await tx.roleAssignment.findMany({ where: { branch_id: row.from_shift.branch_id, revoked_at: null, role: { name: role }, staff_id: { not: row.from_shift.staff_id } }, select: { staff_id: true } });
    await tx.notification.createMany({ data: people.map((p) => ({ recipient_account_id: p.staff_id, notif_type: type, channel: 'IN_APP' as const, ref_type: 'ShiftHandover', ref_id: row.id, sent_at: this.clock.now(), content })) });
  }

  private async lockTransfer(row: Row, receiverId: string | null) {
    // Nháp ca sau có thể đã lập trước H01 của ca này. Khóa theo chiều bàn giao, trước khóa ca.
    if (receiverId) {
      const draft = await this.db.client.shiftHandover.findUnique({
        where: { from_shift_id: receiverId }, select: { id: true, status: true },
      });
      if (draft?.status === 'DRAFT') await this.db.lock('shift_handover', [draft.id]);
    }
    await this.db.lock('shift', [row.from_shift_id, ...(receiverId ? [receiverId] : [])]);
  }

  // Người nhận phải khác người gửi và đang trong ca bắt đầu sau ca bàn giao.
  private async receivingShift(tx: Tx, scope: AccessScope, row: Row) {
    if (row.from_shift.staff_id === scope.accountId) throw problems.forbidden('Người tiếp nhận không được là người gửi', 'CONFLICT_OF_DUTY');
    const now = this.clock.now();
    const shift = await tx.shift.findFirst({
      where: { staff_id: scope.accountId, branch_id: row.from_shift.branch_id, started_at: { lte: now, gt: row.from_shift.started_at }, OR: [{ ended_at: null }, { ended_at: { gt: now } }], handover_to: null },
    });
    if (!shift) throw problems.guardFailed('Bạn chưa có ca tiếp nhận đang mở', [{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    await this.lockTransfer(row, shift.id);
    const receiver = await tx.shift.findUniqueOrThrow({ where: { id: shift.id }, include: { cash_float: true, handover_to: true, handover_from: true } });
    if (receiver.cash_float || receiver.handover_to || (receiver.handover_from && receiver.handover_from.status !== 'DRAFT') || (receiver.ended_at && receiver.ended_at <= this.clock.now())) {
      throw problems.guardFailed('Ca không thể nhận thêm két', [{ code: 'CASH_FLOAT_ALREADY_OPEN', target: 'shift' }]);
    }
    return receiver;
  }

  // Đóng ca trước; két của ca sau mở bằng số tiền bàn giao.
  private async closeShift(tx: Tx, row: Row, toShiftId?: string): Promise<void> {
    const now = this.clock.now();
    const shift = row.from_shift;
    if ((!shift.ended_at || shift.ended_at > now) && now > shift.started_at) await tx.shift.update({ where: { id: shift.id }, data: { ended_at: now } });
    const stored = row.summary as unknown as Stored;
    const float = await tx.cashFloat.findUnique({ where: { shift_id: shift.id } });
    const report = row.status === 'DISCREPANCY' ? await tx.auditEvent.findFirst({
      where: { entity_type: 'ShiftHandover', entity_id: row.id, action: 'REPORT_DISCREPANCY' }, select: { payload: true },
    }) : null;
    const counted = (report?.payload as Notes | undefined)?.items?.find((i) => i.type === 'CASH')?.countedValue;
    const balance = counted ?? stored.cashInDrawer ?? Number(float?.opening_balance ?? 0) + stored.cashCollected;
    await tx.cashFloat.upsert({ where: { shift_id: shift.id }, create: { shift_id: shift.id, opening_balance: 0, closing_balance: balance }, update: { closing_balance: balance } });
    if (!toShiftId) return;
    await tx.cashFloat.create({ data: { shift_id: toShiftId, opening_balance: balance } });
    const draft = await tx.shiftHandover.findUnique({ where: { from_shift_id: toShiftId }, include: INCLUDE });
    if (draft?.status === 'DRAFT') {
      // Số đếm trước khi nhận két không còn giá trị. Giữ ghi chú và yêu cầu đối chiếu lại.
      const summary = await this.summary(shift.branch_id, toShiftId);
      await this.save(draft, { summary: summary as unknown as Prisma.InputJsonValue }, 'EDIT', { incomingHandoverId: row.id });
    }
  }

  // H03
  async acknowledge(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<HandoverView> {
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'acknowledge', ['SUBMITTED']);
      const shift = await this.receivingShift(tx, scope, row);
      await this.save(row, { status: 'ACKNOWLEDGED', to_shift_id: shift.id, acknowledged_by_staff_id: scope.accountId, acknowledged_at: this.clock.now() }, 'ACKNOWLEDGE', { transition: 'H03' });
      await this.closeShift(tx, row, shift.id);
      return this.detail(scope, id);
    });
  }

  // H04
  async report(scope: AccessScope, id: string, ifMatch: string | undefined, dto: ReportDiscrepanciesDto): Promise<HandoverView> {
    const items = dto.items.map((i) => ({ type: i.type, description: i.description.trim(), ...(i.countedValue !== undefined && { countedValue: i.countedValue }) }));
    if (items.some((i) => i.description.length < 3)) throw problems.validation([{ field: 'items', code: 'TOO_SHORT' }]);
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'discrepancies', ['SUBMITTED']);
      const shift = await this.receivingShift(tx, scope, row);
      const stored = row.summary as unknown as Stored;
      const declared = stored.cashInDrawer ?? stored.cashBalance ?? stored.cashCollected;
      const cashIndex = items.findIndex((item) => item.type === 'CASH');
      await tx.handoverDiscrepancy.createMany({
        data: items.map((i, index) => {
          const row = { handover_id: id, kind: i.type, note: i.description };
          if (i.type === 'CASH') {
            const field = `items[${index}].countedValue`;
            if (i.countedValue == null) throw problems.validation([{ field, code: 'REQUIRED' }]);
            if (i.countedValue === declared || index !== cashIndex) throw problems.validation([{ field, code: 'INVALID_VALUE' }]);
            return { ...row, expected_value: declared, actual_value: i.countedValue };
          }
          // Ràng buộc đòi hai giá trị khác nhau cho cả mục không đo được.
          return { ...row, expected_value: 1, actual_value: i.countedValue != null && i.countedValue !== 1 ? i.countedValue : 0 };
        }),
      });
      const me = await tx.account.findUniqueOrThrow({ where: { id: scope.accountId }, select: { full_name: true } });
      await this.save(row, { status: 'DISCREPANCY', to_shift_id: shift.id }, 'REPORT_DISCREPANCY', { transition: 'H04', items, reportedByName: me.full_name });
      await this.notify(tx, row, 'BRANCH_MANAGER', 'HANDOVER_DISCREPANCY', 'Bàn giao ca có chênh lệch.');
      return this.detail(scope, id);
    });
  }

  // H05
  async escalateOverdue(): Promise<number> {
    const submitted = await this.db.client.shiftHandover.findMany({ where: { status: 'SUBMITTED' }, select: { id: true } });
    const deadlines = await this.deadlines(submitted.map((s) => s.id));
    const now = this.clock.now();
    let count = 0;
    for (const [id, deadline] of deadlines) {
      if (deadline >= now) continue;
      await this.db.run(async (tx) => {
        await this.db.lock('shift_handover', [id]);
        const row = await tx.shiftHandover.findUniqueOrThrow({ where: { id }, include: INCLUDE });
        if (row.status !== 'SUBMITTED') return;
        await this.save(row, { status: 'ESCALATED' }, 'ESCALATE', { transition: 'H05' }, null);
        await this.notify(tx, row, 'BRANCH_MANAGER', 'HANDOVER_ESCALATED', 'Bàn giao ca chưa có người tiếp nhận.');
        count += 1;
      });
    }
    return count;
  }

  // H06, H07
  async resolve(scope: AccessScope, id: string, ifMatch: string | undefined, dto: ResolveHandoverDto): Promise<HandoverView> {
    const resolution = dto.resolution.trim();
    if (resolution.length < 3) throw problems.validation([{ field: 'resolution', code: 'TOO_SHORT' }]);
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'resolve', ['DISCREPANCY', 'ESCALATED']);
      await this.lockTransfer(row, row.to_shift_id);
      const branchId = row.from_shift.branch_id;
      const now = this.clock.now();
      let responsiblePersonName: string | undefined;
      if (dto.responsiblePersonId) {
        const person = await tx.account.findFirst({ where: { id: dto.responsiblePersonId, staff: { isNot: null } }, select: { full_name: true } });
        if (!person) throw problems.validation([{ field: 'responsiblePersonId', code: 'UNKNOWN' }]);
        responsiblePersonName = person.full_name;
      }
      let receiver: string | undefined;
      if (row.status === 'ESCALATED') {
        receiver = dto.selfAcknowledge ? scope.accountId : dto.assigneeId;
        if (!receiver) throw problems.validation([{ field: 'assigneeId', code: 'REQUIRED' }]);
        const eligible = dto.selfAcknowledge || await tx.account.count({ where: { id: receiver, status: 'ACTIVE', staff: { role_assignments: { some: { revoked_at: null, branch_id: branchId, role: { name: 'NVVH' } } } } } });
        if (!eligible || receiver === row.from_shift.staff_id) throw problems.validation([{ field: 'assigneeId', code: 'NOT_ELIGIBLE' }]);
        await tx.handoverAssignee.create({ data: { handover_id: id, staff_id: receiver, assigned_at: now } });
      }
      await this.save(row, {
        status: 'RESOLVED', resolved_by_staff_id: scope.accountId, resolution_note: resolution,
        ...(receiver && { acknowledged_by_staff_id: receiver, acknowledged_at: now }),
      }, 'RESOLVE', { transition: row.status === 'DISCREPANCY' ? 'H06' : 'H07', ...(responsiblePersonName && { responsiblePersonName, responsiblePersonId: dto.responsiblePersonId }) });
      await this.closeShift(tx, row, row.to_shift_id ?? undefined);
      return this.detail(scope, id);
    });
  }
}
