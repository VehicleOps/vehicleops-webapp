import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { pageWindow } from '../../platform/pagination';
import { assertIfMatch } from '../../platform/occ';
import { QUEUES, QueueService } from '../../platform/queue';
import { problems } from '../../platform/problem';
import { Rp01Service } from '../ai/rp01.service';
import { FilesService } from '../files/files.service';
import { specOf } from '../policy/parameters.registry';
import type { IncidentPage, IncidentView, ListIncidentsQuery, ProposalView, ReportIncidentDto, VerifyIncidentDto } from './incident.dto';
import { OPEN_INCIDENT_STATES } from './incident.states';
import { verificationFindings } from './verification';
import { returnPeople } from '../rental/return-people';

// I01 ghi mức độ và ưu tiên bắt buộc trong khi chưa ai đánh giá; RP-01 và ROM đặt giá trị thật sau.
const UNASSESSED = 'UNASSESSED';
const ACTIVE_RENTALS = ['IN_PROGRESS', 'OVERDUE'];
const INCLUDE = {
  rental_order: { select: { customer_id: true, customer: { select: { account: { select: { full_name: true } } } } } },
  order_charges: { where: { charge_type: 'INCIDENT' }, select: { amount: true }, orderBy: { created_at: 'desc' } },
  complaints: { include: { resolved_by: { select: { account: { select: { full_name: true } } } } }, orderBy: { submitted_at: 'asc' } },
  vehicle: { select: { plate_number: true } },
  evidences: { select: { file: { select: { id: true, uploaded_by_account_id: true } } }, orderBy: { id: 'asc' } },
} as const;
type Row = Prisma.IncidentGetPayload<{ include: typeof INCLUDE }>;

@Injectable()
export class IncidentService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService,
    private readonly files: FilesService, private readonly queue: QueueService, private readonly rp01: Rp01Service) {}

  // K05 do hệ thống ghi, V06 do nhân viên ghi khi chưa có sự cố liên kết.
  async record(tx: Tx, incident: { rentalOrderId: string; vehicleId: string; description: string } & (
    { type: 'DAMAGE' | 'TRAFFIC_VIOLATION'; staffId: null } | { type: 'VEHICLE_LOST'; staffId: string }
  )): Promise<string> {
    return this.insert(tx, { ...incident, customerId: null });
  }

  private async insert(tx: Tx, incident: {
    id?: string; vehicleId: string; rentalOrderId: string | null; type: string; description: string;
    staffId: string | null; customerId: string | null;
  }, scope?: AccessScope): Promise<string> {
    const now = this.clock.now();
    // Chi nhánh là chi nhánh quản lý xe tại thời điểm ghi (trigger của nhóm, ERD-21).
    const [at] = await tx.$queryRaw<{ branch: string }[]>`SELECT fn_vehicle_branch_at(${incident.vehicleId}::uuid, ${now}) AS branch`;
    if (scope?.audience === 'internal' && !canAccessBranch(scope, at!.branch)) throw problems.forbidden('Xe thuộc chi nhánh khác');
    const id = incident.id?.toLowerCase() ?? randomUUID();
    const created = await tx.incident.createMany({
      skipDuplicates: true,
      data: {
        id, reported_by_customer_id: incident.customerId,
        branch_id: at!.branch, vehicle_id: incident.vehicleId, rental_order_id: incident.rentalOrderId, incident_type: incident.type,
        source: incident.staffId ? 'STAFF' : incident.customerId ? 'CUSTOMER' : 'SYSTEM', recorded_by_staff_id: incident.staffId,
        severity: UNASSESSED, priority: UNASSESSED, status: 'RECORDED', description: incident.description, occurred_at: now, recorded_at: now,
      },
    });
    if (!created.count) throw problems.conflict('INCIDENT_ALREADY_EXISTS', 'Mã sự cố đã được dùng');
    await this.audit.record({ action: 'RECORD', entityType: 'Incident', entityId: id, entityVersion: 1, toState: 'RECORDED', branchId: at!.branch, actorId: incident.staffId ?? incident.customerId, payload: { transition: 'I01' } });
    return id;
  }

  private async lockTarget(tx: Tx, scope: AccessScope, dto: ReportIncidentDto) {
    const customer = scope.audience === 'customer';
    if (!dto.rentalOrderId && (customer || !dto.vehicleId)) throw problems.validation([{ field: 'rentalOrderId', code: 'REQUIRED' }]);
    const active = { vehicle_id: dto.vehicleId, status: { in: ACTIVE_RENTALS } };
    const orderId = dto.rentalOrderId ?? (await tx.rentalOrder.findFirst({ where: active, select: { id: true } }))?.id;
    if (orderId) await this.db.lock('rental_order', [orderId]);
    const order = orderId ? await tx.rentalOrder.findUnique({ where: { id: orderId } }) : null;
    if (orderId && !order) throw problems.validation([{ field: 'rentalOrderId', code: 'UNKNOWN' }]);
    if (order) {
      const permitted = customer ? order.customer_id === scope.customerId
        : canAccessBranch(scope, order.pickup_branch_id) || canAccessBranch(scope, order.return_branch_id);
      if (!permitted) throw problems.forbidden('Đơn ngoài phạm vi');
      // TN-13 có thể ghi nhận sau khi trả xe. Không tự gán sự cố của xe cho một lượt đã kết thúc.
      const afterReturn = !customer && dto.rentalOrderId && ['RETURNED', 'OPERATIONALLY_CLOSED'].includes(order.status);
      if (!ACTIVE_RENTALS.includes(order.status) && !afterReturn) {
        throw problems.guardFailed('Đơn không còn phù hợp để báo sự cố', [{ target: 'rentalOrderId', code: 'ORDER_NOT_ACTIVE' }]);
      }
    }
    const vehicleId = dto.vehicleId?.toLowerCase() ?? order?.vehicle_id;
    if (!vehicleId || (order && order.vehicle_id !== vehicleId)) throw problems.validation([{ field: 'vehicleId', code: 'INVALID_VALUE' }]);
    await this.db.lock('vehicle', [vehicleId]);
    const vehicle = await tx.vehicle.findUnique({ where: { id: vehicleId }, select: { managing_branch_id: true } });
    if (!vehicle) throw problems.validation([{ field: 'vehicleId', code: 'UNKNOWN' }]);
    if (!customer && !canAccessBranch(scope, vehicle.managing_branch_id)) throw problems.forbidden('Xe thuộc chi nhánh khác');
    // Không lấy khóa đơn sau khóa xe nếu vừa có bàn giao trong lúc chọn xe.
    if (!order && await tx.rentalOrder.count({ where: active })) {
      throw problems.conflict('INVALID_TRANSITION', 'Lượt thuê của xe vừa thay đổi, hãy tải lại');
    }
    return { vehicleId, rentalOrderId: order?.id ?? null };
  }

  async report(scope: AccessScope, dto: ReportIncidentDto, photos: Map<string, string>): Promise<IncidentView> {
    const customer = scope.audience === 'customer';
    if (dto.description.trim().length < 5) throw problems.validation([{ field: 'description', code: 'TOO_SHORT' }]);
    return this.db.run(async (tx) => {
      const target = await this.lockTarget(tx, scope, dto);
      const id = await this.insert(tx, {
        ...(dto.id && { id: dto.id }), ...target,
        type: dto.type, description: dto.description.trim(), staffId: customer ? null : scope.accountId,
        customerId: customer ? scope.customerId : null,
      }, scope);
      await this.attach(tx, scope, id, dto.photoFileIds, photos);
      return this.detail(scope, id);
    });
  }

  async attach(tx: Tx, scope: AccessScope, id: string, ids: string[] | undefined, photos: Map<string, string>) {
    if ((ids?.length ?? 0) !== photos.size) throw problems.validation([{ field: 'photoFileIds', code: 'INVALID_VALUE' }]);
    if (!photos.size) return;
    await this.files.attachIncidentPhotos(tx, scope.accountId, photos);
    await tx.incidentEvidence.createMany({ data: [...photos.keys()].map((object_key) => ({ incident_id: id, object_key, uploaded_at: this.clock.now() })) });
  }

  private async scopedIncident(scope: AccessScope, id: string) {
    const row = await this.db.client.incident.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw problems.notFound('Không có sự cố');
    if (scope.audience === 'customer' ? row.rental_order?.customer_id !== scope.customerId : !canAccessBranch(scope, row.branch_id)) {
      throw problems.forbidden('Sự cố ngoài phạm vi');
    }
    return row;
  }

  async verify(scope: AccessScope, id: string, ifMatch: string | undefined, dto: VerifyIncidentDto, photos: Map<string, string>): Promise<IncidentView> {
    const findings = dto.findings;
    if (findings.trim().length < 5) throw problems.validation([{ field: 'findings', code: 'TOO_SHORT' }]);
    return this.db.run(async (tx) => {
      await this.db.lock('incident', [id]);
      const row = await this.scopedIncident(scope, id);
      assertIfMatch(ifMatch, row.version);
      if (row.status !== 'RECORDED') throw problems.conflict('INVALID_TRANSITION', 'Sự cố không còn chờ xác minh');
      await this.attach(tx, scope, row.id, dto.photoFileIds, photos);
      const updated = await tx.incident.update({ where: { id }, data: {
        status: 'VERIFIED', verified_by_staff_id: scope.accountId, verified_at: this.clock.now(), version: { increment: 1 },
      } });
      await this.audit.record({
        action: 'VERIFY', entityType: 'Incident', entityId: row.id, entityVersion: updated.version,
        branchId: row.branch_id, fromState: row.status, toState: updated.status, payload: { transition: 'I02', findings },
      });
      await this.queue.send(QUEUES.proposal, { incidentId: row.id, version: updated.version }, { retentionSeconds: 86400 });
      return this.detail(scope, row.id);
    });
  }

  async proposal(scope: AccessScope, id: string): Promise<ProposalView> {
    const row = await this.scopedIncident(scope, id);
    const proposal = (await this.rp01.latest([row.id])).get(row.id);
    if (!proposal) throw problems.notFound('Chưa có đề xuất xử lý');
    const { effective, ...details } = proposal;
    return { ...effective, ...details };
  }

  private async views(scope: AccessScope, rows: Row[]): Promise<IncidentView[]> {
    const customer = scope.audience === 'customer';
    const deadlines = new Map<string, Date>();
    if (!customer && rows.length) {
      const times = await this.db.client.$queryRaw<{ id: string; deadline: Date }[]>`
        SELECT id, recorded_at + interval '1 hour' * coalesce(fn_param('V', recorded_at)::float8, ${specOf('V')!.default}::float8) AS deadline
        FROM incident WHERE id = ANY(${rows.map((r) => r.id)}::uuid[])`;
      for (const t of times) deadlines.set(t.id, t.deadline);
    }
    const proposals = await this.rp01.latest(customer ? [] : rows.filter((r) => r.status === 'PROPOSAL').map((r) => r.id));
    const deciding = (row: Row) => scope.activeRole === 'ROM' && (row.status === 'PROPOSAL' || row.status === 'DISPUTED');
    const command = (row: Row) => (row.status === 'PROPOSAL' ? 'decision' : 'resolve');
    const results = await this.results(rows);
    const people = await returnPeople(this.db, customer ? [] : rows.flatMap((r) => r.rental_order_id ?? []));
    const own = (row: Row) => [row.recorded_by_staff_id, row.verified_by_staff_id].includes(scope.audience === 'internal' ? scope.accountId : '');
    return rows.map((row) => ({
      id: row.id, rentalOrderId: row.rental_order_id, type: row.incident_type, description: row.description,
      status: row.status, version: row.version, createdAt: row.recorded_at.toISOString(),
      allowedActions: scope.activeRole === 'NVVH' && row.status === 'RECORDED' ? ['verify'] : deciding(row) && !own(row) ? [command(row)] : [],
      ...(deciding(row) && own(row) && { blockedActions: ['CONFLICT_OF_DUTY'] }),
      photoFileIds: row.evidences.filter(({ file }) => !customer || file.uploaded_by_account_id === scope.accountId).map(({ file }) => file.id),
      ...(!customer && {
        vehicleId: row.vehicle_id, vehiclePlate: row.vehicle.plate_number, branchId: row.branch_id,
        customerName: row.rental_order?.customer.account.full_name ?? null,
        returnedByName: people.get(row.rental_order_id ?? '')?.returnedByName ?? null, receivedByName: people.get(row.rental_order_id ?? '')?.receivedByName ?? null, source: row.source,
        reportedBy: row.reported_by_customer_id ?? row.recorded_by_staff_id, severity: row.severity, priority: row.priority,
        verifyDeadlineAt: row.status === 'RECORDED' ? deadlines.get(row.id)!.toISOString() : null,
        proposal: proposals.get(row.id)?.effective,
        disputes: row.complaints.map((c) => ({
          id: c.id, reason: c.content, photoFileIds: results.get(row.id)?.disputePhotos ?? [], status: c.decided_at ? 'RESOLVED' : 'OPEN', createdAt: c.submitted_at.toISOString(),
          ...(c.decided_at && { resolvedByName: c.resolved_by?.account.full_name, resolvedAt: c.decided_at.toISOString() }),
        })),
      }),
      ...(customer && this.customerResult(row, results.get(row.id))),
    }));
  }

  // Hạn khiếu nại: K chốt trên đơn, nhưng không quá K hiện hành vì trigger của nhóm kiểm theo lúc gửi.
  async disputeDeadlines(ids: string[]): Promise<Map<string, Date>> {
    if (!ids.length) return new Map();
    const now = this.clock.now();
    const rows = await this.db.client.$queryRaw<{ id: string; deadline: Date }[]>`
      SELECT i.id::text AS id, i.processed_at + interval '1 day' * least(coalesce((p.policy_values->>'COMPLAINT_WINDOW_DAYS')::float8, k.days), k.days) AS deadline
      FROM incident i
      LEFT JOIN price_snapshot p ON p.rental_order_id = i.rental_order_id
      CROSS JOIN (SELECT coalesce(fn_param('COMPLAINT_WINDOW_DAYS', ${now})::float8, ${specOf('COMPLAINT_WINDOW_DAYS')!.default}::float8) AS days) k
      WHERE i.id = ANY(${ids}::uuid[]) AND i.processed_at IS NOT NULL`;
    return new Map(rows.map((r) => [r.id, r.deadline]));
  }

  // Nội dung kết quả, phản hồi khiếu nại nằm ở thông báo và lưu vết vì không có cột riêng.
  private async results(rows: Row[]) {
    const ids = rows.filter((r) => r.processed_at).map((r) => r.id);
    const map = new Map<string, { message: string | null; response: string | null; disputePhotos: string[]; deadline: Date | undefined }>();
    if (!ids.length) return map;
    const [notices, events, deadlines] = await Promise.all([
      this.db.client.notification.findMany({ where: { ref_type: 'Incident', ref_id: { in: ids }, notif_type: 'INCIDENT_RESULT' }, select: { ref_id: true, content: true } }),
      this.db.client.auditEvent.findMany({ where: { entity_type: 'Incident', entity_id: { in: ids }, action: { in: ['DISPUTE', 'RESOLVE'] } }, select: { entity_id: true, action: true, payload: true } }),
      this.disputeDeadlines(ids),
    ]);
    for (const id of ids) {
      const mine = events.filter((e) => e.entity_id === id);
      const of = (action: string) => mine.find((e) => e.action === action)?.payload as { response?: string; photoFileIds?: string[] } | undefined;
      map.set(id, { message: notices.find((n) => n.ref_id === id)?.content ?? null, response: of('RESOLVE')?.response ?? null, disputePhotos: of('DISPUTE')?.photoFileIds ?? [], deadline: deadlines.get(id) });
    }
    return map;
  }

  private customerResult(row: Row, result: { message: string | null; response: string | null; deadline: Date | undefined } | undefined): Partial<IncidentView> {
    const complaint = row.complaints.at(-1);
    const processed = row.status === 'PROCESSED';
    const canDispute = processed && !complaint && result?.deadline !== undefined && this.clock.now() <= result.deadline;
    return {
      allowedActions: processed ? ['accept', ...(canDispute ? ['dispute'] : [])] : [],
      canAccept: processed, canDispute,
      disputeDeadlineAt: result?.deadline?.toISOString() ?? null,
      result: row.approved_at ? { action: row.resolution_plan ?? '', deductionAmount: Number(row.order_charges[0]?.amount ?? 0), message: result?.message ?? null } : null,
      dispute: complaint ? { status: complaint.decided_at ? 'RESOLVED' : 'OPEN', reason: complaint.content, response: result?.response ?? null } : null,
    };
  }

  async detail(scope: AccessScope, id: string): Promise<IncidentView> {
    const row = await this.scopedIncident(scope, id);
    const view = (await this.views(scope, [row]))[0]!;
    if (scope.audience === 'internal') {
      // D-63: tên người ghi nhận (nhân viên hoặc khách gửi) và người xác minh, chỉ cho người dùng nội bộ.
      const ids = [row.recorded_by_staff_id ?? row.reported_by_customer_id, row.verified_by_staff_id].filter((v): v is string => Boolean(v));
      const accounts = ids.length ? await this.db.client.account.findMany({ where: { id: { in: ids } }, select: { id: true, full_name: true } }) : [];
      const names = new Map(accounts.map((a) => [a.id, a.full_name]));
      view.recordedByName = names.get(row.recorded_by_staff_id ?? row.reported_by_customer_id ?? '') ?? null;
      view.verifiedByName = row.verified_by_staff_id ? names.get(row.verified_by_staff_id) ?? null : null;
    }
    if (scope.audience === 'internal' && row.verified_by_staff_id && row.verified_at) {
      const findings = await verificationFindings(this.db.client, row.id);
      if (findings) view.verification = { findings, by: row.verified_by_staff_id, at: row.verified_at.toISOString() };
    }
    if (scope.audience === 'internal' && row.approved_by_staff_id && row.approved_at) {
      // Lý do và khoản khấu trừ không có cột riêng: lấy từ lưu vết I04.
      const [event] = await this.db.client.$queryRaw<{ payload: Omit<NonNullable<IncidentView['decision']>, 'decidedBy' | 'decidedByName' | 'decidedAt'> }[]>`
        SELECT payload FROM audit_event WHERE entity_type = 'Incident' AND entity_id = ${row.id} AND action = 'DECIDE' LIMIT 1`;
      const staff = await this.db.client.account.findUniqueOrThrow({ where: { id: row.approved_by_staff_id }, select: { full_name: true } });
      if (event) {
        const { decision, severity, priority, action, blocksOperation, deductionAmount, reason } = event.payload;
        // Khiếu nại có thể đã giảm khoản khấu trừ.
        view.decision = { ...(event.payload.unrecoverable && { unrecoverable: true }), decision, severity, priority, action, blocksOperation, deductionAmount: row.order_charges[0] ? Number(row.order_charges[0].amount) : deductionAmount, reason, decidedBy: row.approved_by_staff_id, decidedByName: staff.full_name, decidedAt: row.approved_at.toISOString() };
      }
    }
    return view;
  }

  async list(scope: AccessScope, query: ListIncidentsQuery): Promise<IncidentPage> {
    const customer = scope.audience === 'customer';
    if (query.branchId && (customer || !canAccessBranch(scope, query.branchId))) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const where: Prisma.IncidentWhereInput = {
      ...(customer ? { rental_order: { customer_id: scope.customerId! } } : { branch_id: query.branchId ?? branchFilter(scope) }),
      ...(query.rentalOrderId && { rental_order_id: query.rentalOrderId }), ...(query.status && { status: { in: query.status.split(',').map((x) => x.trim()).filter(Boolean) } }),
    };
    const { page, pageSize, take, skip } = pageWindow(query);
    const [rows, total] = await Promise.all([
      this.db.client.incident.findMany({ where, include: INCLUDE, orderBy: [{ recorded_at: 'desc' }, { id: 'desc' }], take, skip }),
      this.db.client.incident.count({ where }),
    ]);
    return { items: await this.views(scope, rows), meta: { total, page, pageSize } };
  }

  // D06, D09 (D-43): còn sự cố chưa xử lý xong thì giữ cọc.
  async hasOpen(rentalOrderId: string): Promise<boolean> {
    return (await this.db.client.incident.count({ where: { rental_order_id: rentalOrderId, status: { in: [...OPEN_INCIDENT_STATES] } } })) > 0;
  }
}
