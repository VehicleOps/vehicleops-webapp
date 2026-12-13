import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit, Inject } from '@nestjs/common';
import type { Prisma, Vehicle } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { pageWindow } from '../../platform/pagination';
import { ProblemError, problems } from '../../platform/problem';
import { vnDateOf } from '../../platform/vn-date';
import { periodicDue } from './periodic';
import { FilesService } from '../files/files.service';
import { ParametersService } from '../policy/parameters.service';
import type {
  AssignMaintenanceDto, CancelMaintenanceDto, CompleteMaintenanceDto, CreateMaintenanceDto, DecideMaintenanceDto,
  ListMaintenanceQuery, MaintenanceDecisionResult, MaintenancePage, MaintenanceView, SendToGarageDto,
} from './maintenance.dto';

const OPEN_STATES = ['OPEN', 'IN_PROGRESS', 'AT_GARAGE'];
const STATES = [...OPEN_STATES, 'COMPLETED', 'CANCELLED'];
// Thời lượng một lịch giữ bảo dưỡng [PROPOSED].
const HOLD_MS = 24 * 3600_000;
// Gia hạn lịch giữ khi còn dưới một giờ mà lệnh chưa xong.
const EXTEND_AHEAD_MS = 3600_000;
const SWEEP_MS = 300_000;
const MAX_SCHEDULE_DAYS = 30;

const INCLUDE = {
  vehicle: { include: { model: true } },
  created_by: { include: { account: true } },
  assignments: { where: { status: 'ASSIGNED' }, include: { staff: { include: { account: true } } } },
  schedule_holds: { where: { is_active: true } },
} satisfies Prisma.MaintenanceOrderInclude;
type Row = Prisma.MaintenanceOrderGetPayload<{ include: typeof INCLUDE }>;

interface Notes {
  romDecision?: { decision: string; reason: string; byName: string; at: string };
}
interface Facts {
  notes: Map<string, Notes>;
  chain: Map<string, number>;
  limit: number;
}
interface NewOrder {
  vehicleId: string;
  staffId: string;
  branchId: string;
  reason: string;
  readinessCheckId?: string;
  incidentId?: string;
  // Ngày ROM chọn (YYYY-MM-DD, giờ Việt Nam); không có nghĩa là sửa ngay.
  date?: string;
  // Lệnh ROM lập không vì sự cố thì trùng lịch đơn là từ chối.
  strict?: boolean;
}

const vnMidnight = (date: string): Date => new Date(`${date}T00:00:00+07:00`);
const scheduleConflict = (): ProblemError =>
  new ProblemError(409, 'SCHEDULE_CONFLICT', 'Xe có lịch khác trong khoảng bảo dưỡng', [{ code: 'SCHEDULE_CONFLICT', field: 'scheduledStartAt' }]);

@Injectable()
export class MaintenanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Maintenance');
  private sweeper: NodeJS.Timeout | undefined;

  constructor(@Inject(CONFIG) private readonly config: AppConfig, private readonly db: Database, private readonly clock: Clock,
    private readonly audit: AuditService, private readonly files: FilesService, private readonly parameters: ParametersService) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    this.sweeper = setInterval(() => void this.sweep().catch((e: Error) => this.logger.error(`Lịch bảo dưỡng: ${e.message}`)), SWEEP_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  // Lệnh đã tới lúc làm. Lệnh hẹn cho tương lai chưa chặn kiểm tra sẵn sàng.
  async openOrders(vehicleId: string): Promise<string[]> {
    const now = this.clock.now();
    const rows = await this.db.client.maintenanceOrder.findMany({
      where: { vehicle_id: vehicleId, status: { in: OPEN_STATES } },
      include: { vehicle: { select: { status: true } }, schedule_holds: { where: { is_active: true } } }, orderBy: { opened_at: 'asc' },
    });
    return rows.filter((o) => o.status !== 'OPEN' || o.vehicle.status === 'MAINTENANCE' || o.schedule_holds.every((h) => h.start_at <= now)).map((o) => o.id);
  }

  // Lệnh đã tới lúc làm trong số lệnh đang mở của các xe.
  async due(vehicleIds: string[]): Promise<string[]> {
    return (await Promise.all([...new Set(vehicleIds)].map((id) => this.openOrders(id)))).flat();
  }

  // Lệnh chạm ngưỡng liên tiếp còn chờ quản lý quyết định (Hộp thư).
  async pendingDecisions(branch: string | { in: string[] } | undefined) {
    const rows = await this.db.client.maintenanceOrder.findMany({ where: { status: { in: OPEN_STATES }, previous_order_id: { not: null }, ...(branch && { vehicle: { managing_branch_id: branch } }) }, include: INCLUDE });
    const facts = await this.factsFor(rows);
    return rows.filter((r) => this.flagged(r, facts)).map((r) => ({ id: r.id, branchId: r.vehicle.managing_branch_id, plate: r.vehicle.plate_number, consecutive: facts.chain.get(r.id)!, openedAt: r.opened_at }));
  }

  private async anyOpen(vehicleId: string) {
    return this.db.client.maintenanceOrder.findFirst({
      where: { vehicle_id: vehicleId, status: { in: OPEN_STATES } }, include: { schedule_holds: { where: { is_active: true } } }, orderBy: { opened_at: 'asc' },
    });
  }

  // Sự cố đã quyết định là chặn khai thác mà chưa có lệnh bảo dưỡng nào của nó hoàn tất (C4).
  async unrepairedIncidents(vehicleId: string): Promise<string[]> {
    const rows = await this.db.client.$queryRaw<{ id: string }[]>`
      SELECT i.id::text AS id FROM incident i
      WHERE i.vehicle_id = ${vehicleId}::uuid AND i.status IN ('PROCESSED', 'DISPUTED', 'CLOSED') AND i.incident_type <> 'TRAFFIC_VIOLATION'
        AND EXISTS (SELECT 1 FROM audit_event a WHERE a.entity_type = 'Incident' AND a.entity_id = i.id::text AND a.action = 'DECIDE' AND a.payload->>'blocksOperation' = 'true')
        AND NOT EXISTS (SELECT 1 FROM maintenance_order m WHERE m.incident_id = i.id AND m.status = 'COMPLETED')
      ORDER BY i.approved_at, i.id`;
    return rows.map((r) => r.id);
  }

  // M01 trong giao dịch của V08, V10, V11 và lệnh hẹn ngày. Xe đã có lệnh chưa bắt đầu thì dùng lại lệnh đó.
  async open(tx: Tx, order: NewOrder): Promise<string> {
    const incidentId = order.incidentId ?? (await this.unrepairedIncidents(order.vehicleId))[0] ?? null;
    const existing = await this.anyOpen(order.vehicleId);
    if (existing) return this.reuse(tx, existing, incidentId, order);

    const previous = order.date ? null : await this.failedRepair(tx, order.vehicleId, incidentId);
    const created = await tx.maintenanceOrder.create({
      data: { vehicle_id: order.vehicleId, created_by_staff_id: order.staffId, readiness_check_id: order.readinessCheckId ?? null, incident_id: incidentId, previous_order_id: previous, reason: order.reason, mode: 'INTERNAL', status: 'OPEN', opened_at: this.clock.now() },
    });
    await this.audit.record({ action: 'OPEN', entityType: 'MaintenanceOrder', entityId: created.id, entityVersion: 1, toState: 'OPEN', branchId: order.branchId, payload: { transition: 'M01', incidentId, ...(order.date && { date: order.date }) } });
    await this.schedule(tx, created.id, order.vehicleId, order.branchId, order.date, order.strict === true);
    if (previous && (await this.chainOf([created.id])).get(created.id)! >= (await this.parameters.current('L'))) {
      await this.notifyManagers(tx, order.branchId, 'MAINTENANCE_CONSECUTIVE', 'MaintenanceOrder', created.id, 'Xe đã chạm ngưỡng lệnh bảo dưỡng liên tiếp, cần quyết định.');
    }
    return created.id;
  }

  private async reuse(tx: Tx, existing: { id: string; status: string; version: number; reason: string; incident_id: string | null; schedule_holds: { start_at: Date }[] }, incidentId: string | null, order: NewOrder): Promise<string> {
    await this.db.lock('maintenance_order', [existing.id]);
    const future = existing.status === 'OPEN' && existing.schedule_holds.some((h) => h.start_at > this.clock.now());
    if (!future && (existing.incident_id || !incidentId)) return existing.id;
    const updated = await tx.maintenanceOrder.update({
      where: { id: existing.id },
      data: {
        ...(!existing.incident_id && { incident_id: incidentId }),
        ...(order.readinessCheckId && { readiness_check_id: order.readinessCheckId }),
        ...(future && { reason: `${existing.reason}; ${order.reason}` }),
        version: { increment: 1 },
      },
    });
    await this.audit.record({ action: 'RESCHEDULE', entityType: 'MaintenanceOrder', entityId: existing.id, entityVersion: updated.version, branchId: order.branchId, payload: { incidentId, reason: order.reason, broughtForward: future } });
    if (future) {
      await tx.vehicleScheduleHold.updateMany({ where: { maintenance_order_id: existing.id, is_active: true }, data: { is_active: false } });
      await this.schedule(tx, existing.id, order.vehicleId, order.branchId, undefined, false);
    }
    return existing.id;
  }

  // BR-S32: chỉ nối chuỗi khi xe quay lại ngay sau một lệnh đã xong mà chưa qua lượt thuê nào.
  // Sự cố khác của cùng lần nhận lại, hoặc đã ghi trước khi lệnh trước hoàn tất, không phải sửa không dứt.
  private async failedRepair(tx: Tx, vehicleId: string, incidentId: string | null): Promise<string | null> {
    const last = await tx.maintenanceOrder.findFirst({ where: { vehicle_id: vehicleId, status: 'COMPLETED' }, orderBy: { completed_at: 'desc' } });
    if (!last) return null;
    if (await tx.rentalOrder.count({ where: { vehicle_id: vehicleId, actual_pickup_at: { gt: last.completed_at! } } })) return null;
    if (incidentId) {
      const incident = await tx.incident.findUniqueOrThrow({ where: { id: incidentId }, select: { recorded_at: true, rental_order_id: true } });
      if (incident.recorded_at <= last.completed_at!) return null;
      const sameReturn = incident.rental_order_id && (await tx.maintenanceOrder.count({ where: { vehicle_id: vehicleId, status: 'COMPLETED', incident: { rental_order_id: incident.rental_order_id } } }));
      if (sameReturn) return null;
    }
    return last.id;
  }

  // Lịch giữ bảo dưỡng. Ngày ROM chọn: 24 giờ từ 00:00. Sửa ngay: từ lúc này, sau khoảng đệm của lượt vừa trả.
  private async schedule(tx: Tx, orderId: string, vehicleId: string, branchId: string, date: string | undefined, strict: boolean): Promise<void> {
    await tx.vehicleScheduleHold.updateMany({ where: { vehicle_id: vehicleId, is_active: true, maintenance_order: { status: { in: ['COMPLETED', 'CANCELLED'] } } }, data: { is_active: false } });
    const now = this.clock.now();
    let start = date && date > vnDateOf(now) ? vnMidnight(date) : now;
    const returned = await tx.vehicleScheduleHold.findFirst({
      where: { vehicle_id: vehicleId, is_active: true, start_at: { lt: new Date(start.getTime() + HOLD_MS) }, end_at: { gt: start }, rental_order: { status: { notIn: ['CONFIRMED', 'IN_PROGRESS', 'OVERDUE'] } } },
      orderBy: { end_at: 'desc' },
    });
    if (returned) start = returned.end_at;
    let end = new Date(start.getTime() + HOLD_MS);
    const clashes = await tx.vehicleScheduleHold.findMany({
      where: { vehicle_id: vehicleId, is_active: true, start_at: { lt: end }, end_at: { gt: start } }, orderBy: { start_at: 'asc' },
    });
    if (clashes.length > 0) {
      if (strict) throw scheduleConflict();
      // Xe hỏng thì vẫn phải vào sửa: giữ tới đơn kế tiếp và báo quản lý đổi xe.
      for (const clash of clashes) {
        if (clash.rental_order_id) await this.notifySwap(tx, branchId, clash.rental_order_id);
      }
      end = clashes[0]!.start_at;
    }
    if (end > start) await tx.vehicleScheduleHold.create({ data: { vehicle_id: vehicleId, maintenance_order_id: orderId, start_at: start, end_at: end } });
  }

  private async notifyManagers(tx: Tx, branchId: string, type: string, refType: string, refId: string, content: string): Promise<void> {
    const managers = await tx.roleAssignment.findMany({ where: { branch_id: branchId, revoked_at: null, role: { name: 'BRANCH_MANAGER' } }, select: { staff_id: true } });
    await tx.notification.createMany({ data: managers.map((m) => ({ recipient_account_id: m.staff_id, notif_type: type, channel: 'IN_APP' as const, ref_type: refType, ref_id: refId, sent_at: this.clock.now(), content })) });
  }

  private async notifySwap(tx: Tx, branchId: string, orderId: string): Promise<void> {
    if (await tx.notification.count({ where: { notif_type: 'VEHICLE_SWAP_REQUIRED', ref_type: 'RentalOrder', ref_id: orderId } })) return;
    await this.notifyManagers(tx, branchId, 'VEHICLE_SWAP_REQUIRED', 'RentalOrder', orderId, 'Đơn cần đổi xe vì xe đã phân phải bảo dưỡng.');
  }

  private async chainOf(ids: string[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.client.$queryRaw<{ id: string; n: number }[]>`
      SELECT maintenance_order_id::text AS id, consecutive_no::int AS n FROM v_maintenance_order_chain WHERE maintenance_order_id::text = ANY(${ids})`;
    return new Map(rows.map((r) => [r.id, r.n]));
  }

  private async factsFor(rows: Row[]): Promise<Facts> {
    const ids = rows.map((r) => r.id);
    const events = await this.db.client.auditEvent.findMany({
      where: { entity_type: 'MaintenanceOrder', entity_id: { in: ids }, action: 'CHAIN_DECISION' }, orderBy: { entity_version: 'asc' },
    });
    const notes = new Map<string, Notes>();
    for (const e of events) {
      const payload = e.payload as { decision: string; reason: string; byName: string; at: string };
      notes.set(e.entity_id!, { romDecision: { decision: payload.decision, reason: payload.reason, byName: payload.byName, at: payload.at } });
    }
    return { notes, chain: await this.chainOf(ids), limit: await this.parameters.current('L') };
  }

  // Cờ lệnh liên tiếp còn chờ ROM.
  private flagged(row: Row, facts: Facts): boolean {
    return OPEN_STATES.includes(row.status) && (facts.chain.get(row.id) ?? 1) >= facts.limit && !facts.notes.get(row.id)?.romDecision;
  }

  private view(scope: AccessScope, row: Row, facts: Facts): MaintenanceView {
    const assigned = row.assignments[0];
    const note = facts.notes.get(row.id);
    const needsRomAttention = this.flagged(row, facts);
    let allowed: string[] = [];
    if (scope.activeRole === 'NVVH') {
      if (row.status === 'OPEN' && assigned?.staff_id === scope.accountId) allowed.push('start');
      if (row.status === 'OPEN' || row.status === 'IN_PROGRESS') allowed.push('send-to-garage');
      if (row.status === 'IN_PROGRESS' || row.status === 'AT_GARAGE') allowed.push('complete');
    } else {
      if (row.status === 'OPEN' || row.status === 'IN_PROGRESS') allowed.push('assign');
      if (OPEN_STATES.includes(row.status)) allowed.push('cancel');
      if (needsRomAttention) allowed.push('decision');
    }
    if (needsRomAttention) allowed = allowed.filter((a) => a !== 'start' && a !== 'send-to-garage');
    return {
      id: row.id, vehicleId: row.vehicle_id, vehiclePlate: row.vehicle.plate_number, modelName: `${row.vehicle.model.brand} ${row.vehicle.model.model_name}`,
      vehicleStatus: row.vehicle.status, branchId: row.vehicle.managing_branch_id, reason: row.reason,
      source: row.incident_id ? 'INCIDENT' : row.readiness_check_id ? 'READINESS_CHECK' : 'MANUAL', incidentId: row.incident_id,
      status: row.status, version: row.version, createdBy: row.created_by_staff_id, createdByName: row.created_by.account.full_name, createdAt: row.opened_at.toISOString(),
      assigneeId: assigned?.staff_id ?? null, assigneeName: assigned?.staff.account.full_name ?? null,
      ...(row.garage_name && { garageName: row.garage_name }), ...(row.garage_contact && { garageContact: row.garage_contact }),
      ...(row.result && { result: row.result }), ...(row.cost !== null && { actualCost: Number(row.cost) }),
      ...(row.completed_odometer !== null && { odo: row.completed_odometer }), ...(row.completed_at && { completedAt: row.completed_at.toISOString() }),
      consecutive: facts.chain.get(row.id) ?? 1, needsRomAttention,
      ...(note?.romDecision && { romDecision: note.romDecision }), ...(row.cancel_reason && { cancelReason: row.cancel_reason }),
      ...(row.schedule_holds[0] && { scheduledStartAt: row.schedule_holds[0].start_at.toISOString(), scheduledEndAt: row.schedule_holds[0].end_at.toISOString() }),
      allowedActions: allowed,
    };
  }

  private async load(scope: AccessScope, id: string): Promise<Row> {
    const row = await this.db.client.maintenanceOrder.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw problems.notFound('Không có lệnh bảo dưỡng');
    if (!canAccessBranch(scope, row.vehicle.managing_branch_id)) throw problems.forbidden('Lệnh thuộc chi nhánh ngoài phạm vi');
    return row;
  }

  async detail(scope: AccessScope, id: string): Promise<MaintenanceView> {
    const row = await this.load(scope, id);
    return this.view(scope, row, await this.factsFor([row]));
  }

  async list(scope: AccessScope, query: ListMaintenanceQuery): Promise<MaintenancePage> {
    if (query.branchId && !canAccessBranch(scope, query.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const statuses = query.status?.split(',').filter(Boolean) ?? [];
    if (statuses.some((s) => !STATES.includes(s))) throw problems.validation([{ field: 'status', code: 'INVALID_VALUE' }]);
    const branch = query.branchId ?? branchFilter(scope);
    const where: Prisma.MaintenanceOrderWhereInput = {
      ...(branch && { vehicle: { managing_branch_id: branch } }), ...(statuses.length > 0 && { status: { in: statuses } }),
      ...(query.vehicleId && { vehicle_id: query.vehicleId }), ...(query.assigneeId && { assignments: { some: { staff_id: query.assigneeId, status: 'ASSIGNED' } } }),
    };
    const { page, pageSize, skip, take } = pageWindow(query);
    const [rows, total] = await Promise.all([
      this.db.client.maintenanceOrder.findMany({ where, include: INCLUDE, orderBy: [{ opened_at: 'desc' }, { id: 'desc' }], skip, take }),
      this.db.client.maintenanceOrder.count({ where }),
    ]);
    const facts = await this.factsFor(rows);
    return { items: rows.map((r) => this.view(scope, r, facts)), meta: { total, page, pageSize } };
  }

  // ROM lập lệnh: sửa ngay (V11, hoặc V08, V10 khi có sự cố) hoặc hẹn ngày (lịch giữ, V11 khi tới giờ).
  async create(scope: AccessScope, dto: CreateMaintenanceDto): Promise<MaintenanceView> {
    const reason = dto.reason.trim();
    if (reason.length < 3) throw problems.validation([{ field: 'reason', code: 'TOO_SHORT' }]);
    return this.db.run(async (tx) => {
      await this.db.lock('vehicle', [dto.vehicleId]);
      const vehicle = await tx.vehicle.findUnique({ where: { id: dto.vehicleId } });
      if (!vehicle) throw problems.validation([{ field: 'vehicleId', code: 'INVALID_VALUE' }]);
      if (!canAccessBranch(scope, vehicle.managing_branch_id)) throw problems.forbidden('Xe ngoài phạm vi');
      const id = await this.place(tx, scope, vehicle, reason, dto.scheduledStartAt, dto.incidentId);
      if (dto.assigneeId) await this.setAssignee(tx, id, dto.assigneeId, vehicle.managing_branch_id);
      return this.detail(scope, id);
    });
  }

  // Xe đã được khóa.
  private async place(tx: Tx, scope: AccessScope, vehicle: Vehicle, reason: string, scheduledStartAt: string | undefined, chosenIncident?: string): Promise<string> {
    const today = vnDateOf(this.clock.now());
    const date = scheduledStartAt ? vnDateOf(new Date(scheduledStartAt)) : undefined;
    if (date && (date < today || date > vnDateOf(new Date(this.clock.now().getTime() + MAX_SCHEDULE_DAYS * 86400_000)))) {
      throw problems.validation([{ field: 'scheduledStartAt', code: 'INVALID_VALUE' }]);
    }
    if (chosenIncident) {
      const eligible = await tx.incident.count({ where: { id: chosenIncident, vehicle_id: vehicle.id, status: { in: ['PROCESSED', 'DISPUTED', 'CLOSED'] }, incident_type: { not: 'TRAFFIC_VIOLATION' }, approved_at: { not: null } } });
      if (!eligible) throw problems.guardFailed('Sự cố không thuộc xe này hoặc chưa được quyết định', [{ code: 'NOT_ELIGIBLE', target: 'incidentId' }]);
    }
    const incidentId = chosenIncident ?? (await this.unrepairedIncidents(vehicle.id))[0];
    const later = Boolean(date && date > today);
    const existing = await this.anyOpen(vehicle.id);
    // Lệnh hẹn sau đang chờ được dùng lại khi xe phải sửa ngay vì sự cố.
    const bringForward = !later && Boolean(incidentId) && existing?.status === 'OPEN' && existing.schedule_holds.some((h) => h.start_at > this.clock.now());
    if (existing && !bringForward) throw problems.conflict('MAINTENANCE_ALREADY_OPEN', 'Xe đã có lệnh bảo dưỡng đang mở');
    const dueOnReturn = !later && ['RETURNED_INSPECTING', 'CLEANING'].includes(vehicle.status)
      && (await periodicDue(tx, { ids: [vehicle.id] })).length > 0;
    const blocked = later
      ? ['RETIRED', 'OUT_OF_SERVICE'].includes(vehicle.status)
      : !['AVAILABLE', 'MAINTENANCE', ...(incidentId || dueOnReturn ? ['RETURNED_INSPECTING', 'CLEANING'] : [])].includes(vehicle.status);
    if (blocked) throw problems.conflict('INVALID_TRANSITION', `Không lập được lệnh khi xe đang ${vehicle.status}`);
    const id = await this.open(tx, { vehicleId: vehicle.id, staffId: scope.accountId, branchId: vehicle.managing_branch_id, reason, incidentId, date: later ? date : undefined, strict: later || !incidentId });
    if (!later && vehicle.status !== 'MAINTENANCE') {
      const transition = vehicle.status === 'AVAILABLE' ? 'V11' : vehicle.status === 'CLEANING' ? 'V10' : 'V08';
      await this.moveVehicle(tx, vehicle, 'MAINTENANCE', transition, { reason });
    }
    return id;
  }

  // Tới giờ hẹn thì đưa xe vào bảo dưỡng (V11); lệnh chưa xong mà sắp hết lịch giữ thì gia hạn.
  async sweep(): Promise<void> {
    const now = this.clock.now();
    const due = await this.db.client.vehicleScheduleHold.findMany({
      where: { is_active: true, maintenance_order: { status: { in: OPEN_STATES } }, OR: [{ start_at: { lte: now }, maintenance_order: { status: 'OPEN' }, vehicle: { status: 'AVAILABLE' } }, { end_at: { lte: new Date(now.getTime() + EXTEND_AHEAD_MS) } }] },
      select: { id: true, vehicle_id: true },
    });
    for (const item of due) {
      await this.db.run(async (tx) => {
        await this.db.lock('vehicle', [item.vehicle_id]);
        const hold = await tx.vehicleScheduleHold.findUniqueOrThrow({ where: { id: item.id }, include: { maintenance_order: true, vehicle: true } });
        const order = hold.maintenance_order!;
        if (!hold.is_active || !OPEN_STATES.includes(order.status) || hold.start_at > now) return;
        if (order.status === 'OPEN' && hold.vehicle.status === 'AVAILABLE') await this.moveVehicle(tx, hold.vehicle, 'MAINTENANCE', 'V11', { maintenanceOrderId: order.id }, null);
        if (hold.end_at > new Date(now.getTime() + EXTEND_AHEAD_MS)) return;
        const next = await tx.vehicleScheduleHold.findFirst({ where: { vehicle_id: hold.vehicle_id, is_active: true, id: { not: hold.id }, start_at: { gte: hold.end_at } }, orderBy: { start_at: 'asc' } });
        const wanted = new Date(now.getTime() + HOLD_MS);
        const end = next && next.start_at < wanted ? next.start_at : wanted;
        if (end > hold.end_at) await tx.vehicleScheduleHold.update({ where: { id: hold.id }, data: { end_at: end } });
        if (next?.rental_order_id && next.start_at < wanted) await this.notifySwap(tx, hold.vehicle.managing_branch_id, next.rental_order_id);
      });
    }
  }

  private async moveVehicle(tx: Tx, vehicle: Vehicle, to: string, transition: string, extra: Record<string, unknown> = {}, actorId?: null): Promise<void> {
    const updated = await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: to, version: { increment: 1 }, ...(to === 'RETIRED' && { retired_at: this.clock.now() }) } });
    await this.audit.record({ action: transition, entityType: 'Vehicle', entityId: vehicle.id, entityVersion: updated.version, fromState: vehicle.status, toState: to, branchId: vehicle.managing_branch_id, ...(actorId === null && { actorId }), payload: { transition, ...extra } });
  }

  private async setAssignee(tx: Tx, orderId: string, staffId: string, branchId: string): Promise<void> {
    const eligible = await tx.account.count({ where: { id: staffId, status: 'ACTIVE', staff: { role_assignments: { some: { revoked_at: null, branch_id: branchId, role: { name: 'NVVH' } } } } } });
    if (!eligible) throw problems.validation([{ field: 'assigneeId', code: 'NOT_ELIGIBLE' }]);
    const now = this.clock.now();
    await tx.maintenanceAssignment.updateMany({ where: { maintenance_order_id: orderId, staff_id: { not: staffId } }, data: { status: 'REVOKED' } });
    await tx.maintenanceAssignment.upsert({
      where: { maintenance_order_id_staff_id: { maintenance_order_id: orderId, staff_id: staffId } },
      create: { maintenance_order_id: orderId, staff_id: staffId, status: 'ASSIGNED', assigned_at: now },
      update: { status: 'ASSIGNED', assigned_at: now },
    });
    await tx.notification.create({ data: { recipient_account_id: staffId, notif_type: 'MAINTENANCE_ASSIGNED', channel: 'IN_APP', ref_type: 'MaintenanceOrder', ref_id: orderId, sent_at: now, content: 'Bạn được giao một lệnh bảo dưỡng.' } });
  }

  // Khóa xe rồi lệnh (thứ tự toàn cục), đọc lại và kiểm If-Match.
  private async locked(scope: AccessScope, id: string, ifMatch: string | undefined, command: string, from: string[]): Promise<Row> {
    const found = await this.load(scope, id);
    await this.db.lock('vehicle', [found.vehicle_id]);
    await this.db.lock('maintenance_order', [id]);
    const row = await this.load(scope, id);
    assertIfMatch(ifMatch, row.version);
    if (!from.includes(row.status)) throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "${command}" từ ${row.status}`);
    return row;
  }

  private async save(row: Row, data: Prisma.MaintenanceOrderUpdateInput, action: string, payload: Record<string, unknown>): Promise<void> {
    const updated = await this.db.client.maintenanceOrder.update({ where: { id: row.id }, data: { ...data, version: { increment: 1 } } });
    await this.audit.record({ action, entityType: 'MaintenanceOrder', entityId: row.id, entityVersion: updated.version, fromState: row.status, toState: updated.status, branchId: row.vehicle.managing_branch_id, payload });
  }

  async assign(scope: AccessScope, id: string, ifMatch: string | undefined, dto: AssignMaintenanceDto): Promise<MaintenanceView> {
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'assign', ['OPEN', 'IN_PROGRESS']);
      await this.setAssignee(tx, id, dto.assigneeId, row.vehicle.managing_branch_id);
      await this.save(row, {}, 'ASSIGN', { assigneeId: dto.assigneeId });
      return this.detail(scope, id);
    });
  }

  // M02
  async start(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<MaintenanceView> {
    return this.db.run(async () => {
      const row = await this.locked(scope, id, ifMatch, 'start', ['OPEN']);
      if (row.assignments[0]?.staff_id !== scope.accountId) throw problems.guardFailed('Lệnh chưa được phân công cho bạn', [{ code: 'NOT_ASSIGNED', target: 'maintenanceOrder' }]);
      await this.activate(row);
      await this.save(row, { status: 'IN_PROGRESS' }, 'START', { transition: 'M02' });
      return this.detail(scope, id);
    });
  }

  private async assertDecided(row: Row): Promise<void> {
    if (this.flagged(row, await this.factsFor([row]))) throw problems.guardFailed('Xe chạm ngưỡng lệnh liên tiếp, cần quản lý quyết định', [{ code: 'CONSECUTIVE_DECISION_REQUIRED', target: 'maintenanceOrder' }]);
  }

  // Lệnh hẹn được làm sớm thì dời lịch giữ về lúc này và đưa xe vào bảo dưỡng.
  private async activate(row: Row): Promise<void> {
    await this.assertDecided(row);
    if (row.vehicle.status !== 'MAINTENANCE' && row.vehicle.status !== 'AVAILABLE') throw problems.conflict('INVALID_TRANSITION', `Xe đang ${row.vehicle.status}, chưa vào bảo dưỡng được`);
    await this.db.run(async (tx) => {
      if (row.schedule_holds.some((h) => h.start_at > this.clock.now())) {
        await tx.vehicleScheduleHold.updateMany({ where: { maintenance_order_id: row.id, is_active: true }, data: { is_active: false } });
        await this.schedule(tx, row.id, row.vehicle_id, row.vehicle.managing_branch_id, undefined, true);
      }
      if (row.vehicle.status === 'AVAILABLE') await this.moveVehicle(tx, row.vehicle, 'MAINTENANCE', 'V11', { maintenanceOrderId: row.id });
    });
  }

  // Ảnh được đọc từ kho trước giao dịch. Giao diện tải bằng mục đích ảnh biên bản nên nhận cả hai loại.
  private async photoKeys(accountId: string, ids: string[], field: string): Promise<string[]> {
    for (const id of ids) await this.files.verifyOwned(accountId, id);
    const files = await this.db.client.storedFile.findMany({
      where: { id: { in: ids }, purpose: { in: ['GARAGE_PHOTO', 'INSPECTION_PHOTO'] }, uploaded_by_account_id: accountId, deleted_at: null, status: 'ATTACHED' },
      select: { object_key: true },
    });
    if (files.length !== new Set(ids).size) throw problems.validation([{ field, code: 'UNKNOWN_FILE' }]);
    return files.map((f) => f.object_key);
  }

  private async garagePhotos(tx: Tx, orderId: string, direction: 'HANDOVER' | 'RECEIVE', staffId: string, at: Date, keys: string[]): Promise<void> {
    await tx.garageHandover.create({ data: { maintenance_order_id: orderId, direction, staff_id: staffId, performed_at: at, photos: { create: keys.map((photo_key) => ({ photo_key })) } } });
  }

  // M03, M04
  async sendToGarage(scope: AccessScope, id: string, ifMatch: string | undefined, dto: SendToGarageDto): Promise<MaintenanceView> {
    await this.load(scope, id);
    const garageName = dto.garageName.trim();
    if (!garageName) throw problems.validation([{ field: 'garageName', code: 'REQUIRED' }]);
    const contact = dto.garageContact?.trim();
    if (!contact) throw problems.validation([{ field: 'garageContact', code: 'REQUIRED' }]);
    if (!dto.handoverPhotoFileIds?.length) throw problems.guardFailed('Giao xe cho garage cần ảnh biên bản', [{ code: 'HANDOVER_REPORT_REQUIRED', target: 'handoverPhotoFileIds' }]);
    const keys = await this.photoKeys(scope.accountId, dto.handoverPhotoFileIds, 'handoverPhotoFileIds');
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'send-to-garage', ['OPEN', 'IN_PROGRESS']);
      let romApprovedBy: string | null = null;
      if (row.status === 'IN_PROGRESS') {
        // BR-S14: người đồng ý là quản lý của chi nhánh, khác người thực hiện.
        const rom = dto.romApprovedBy && dto.romApprovedBy !== scope.accountId
          ? await tx.account.count({ where: { id: dto.romApprovedBy, status: 'ACTIVE', staff: { role_assignments: { some: { revoked_at: null, branch_id: row.vehicle.managing_branch_id, role: { name: 'BRANCH_MANAGER' } } } } } })
          : 0;
        if (!rom) throw problems.guardFailed('Cần quản lý khác người thực hiện đồng ý', [{ code: 'ROM_APPROVAL_REQUIRED', target: 'romApprovedBy' }]);
        romApprovedBy = dto.romApprovedBy!;
      }
      if (row.status === 'OPEN') await this.activate(row);
      else await this.assertDecided(row);
      await this.save(row, { status: 'AT_GARAGE', mode: 'GARAGE', garage_name: garageName, garage_contact: contact }, 'SEND_TO_GARAGE',
        { transition: row.status === 'OPEN' ? 'M03' : 'M04', ...(romApprovedBy && { approvedBy: romApprovedBy }) });
      if (romApprovedBy) {
        await tx.notification.create({ data: { recipient_account_id: romApprovedBy, notif_type: 'MAINTENANCE_GARAGE_APPROVAL', channel: 'IN_APP', ref_type: 'MaintenanceOrder', ref_id: id, sent_at: this.clock.now(), content: `Lệnh bảo dưỡng xe ${row.vehicle.plate_number} được chuyển garage với sự đồng ý của bạn.` } });
      }
      await this.garagePhotos(tx, id, 'HANDOVER', scope.accountId, this.clock.now(), keys);
      return this.detail(scope, id);
    });
  }

  // M05, M06 và V12.
  async complete(scope: AccessScope, id: string, ifMatch: string | undefined, dto: CompleteMaintenanceDto): Promise<MaintenanceView> {
    await this.load(scope, id);
    const result = dto.result.trim();
    if (result.length < 3) throw problems.validation([{ field: 'result', code: 'TOO_SHORT' }]);
    const keys = dto.receiptPhotoFileIds ? await this.photoKeys(scope.accountId, dto.receiptPhotoFileIds, 'receiptPhotoFileIds') : [];
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'complete', ['IN_PROGRESS', 'AT_GARAGE']);
      const atGarage = row.status === 'AT_GARAGE';
      if (atGarage && keys.length === 0) throw problems.guardFailed('Nhận xe từ garage cần ảnh biên bản', [{ code: 'HANDOVER_REPORT_REQUIRED', target: 'receiptPhotoFileIds' }]);
      const odometer = dto.odo;
      if (odometer === undefined) throw problems.validation([{ field: 'odo', code: 'REQUIRED' }]);
      if (odometer < row.vehicle.odometer) throw problems.validation([{ field: 'odo', code: 'LESS_THAN_PREVIOUS' }]);
      const now = this.clock.now();
      if (atGarage) {
        const out = await tx.garageHandover.findUnique({ where: { maintenance_order_id_direction: { maintenance_order_id: id, direction: 'HANDOVER' } } });
        // Trigger đòi lượt nhận sau lượt giao.
        const at = out && now <= out.performed_at ? new Date(out.performed_at.getTime() + 1) : now;
        await this.garagePhotos(tx, id, 'RECEIVE', scope.accountId, at, keys);
      }
      await this.save(row, { status: 'COMPLETED', result, cost: dto.actualCost ?? null, completed_at: now, completed_odometer: odometer }, 'COMPLETE', { transition: atGarage ? 'M06' : 'M05' });
      await this.releaseHold(tx, id, row.vehicle_id);
      // Trigger ghi số km vào xe nên phải đọc lại trước khi đổi trạng thái.
      const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: row.vehicle_id } });
      if (vehicle.status === 'MAINTENANCE' && (await this.openOrders(vehicle.id)).length === 0) await this.moveVehicle(tx, vehicle, 'CLEANING', 'V12', { maintenanceOrderId: id });
      return this.detail(scope, id);
    });
  }

  // Hoàn tất: lịch giữ còn lại là khoảng đệm quay vòng, không lấn đơn kế tiếp.
  private async releaseHold(tx: Tx, orderId: string, vehicleId: string): Promise<void> {
    const hold = await tx.vehicleScheduleHold.findFirst({ where: { maintenance_order_id: orderId, is_active: true } });
    if (!hold) return;
    let end = new Date(this.clock.now().getTime() + (await this.parameters.current('BUFFER_MINUTES')) * 60_000);
    const next = await tx.vehicleScheduleHold.findFirst({ where: { vehicle_id: vehicleId, is_active: true, id: { not: hold.id }, start_at: { gte: hold.start_at } }, orderBy: { start_at: 'asc' } });
    if (next && next.start_at < end) end = next.start_at;
    await tx.vehicleScheduleHold.update({ where: { id: hold.id }, data: end > hold.start_at ? { end_at: end } : { is_active: false } });
  }

  // M07 (lập nhầm, V12) và M08 (thanh lý, V15).
  async cancel(scope: AccessScope, id: string, ifMatch: string | undefined, dto: CancelMaintenanceDto): Promise<MaintenanceView> {
    const reason = dto.reason.trim();
    if (reason.length < 3) throw problems.validation([{ field: 'reason', code: 'TOO_SHORT' }]);
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'cancel', dto.retire ? OPEN_STATES : ['OPEN', 'IN_PROGRESS']);
      await this.terminate(tx, row, reason, dto.retire === true);
      return this.detail(scope, id);
    });
  }

  private async terminate(tx: Tx, row: Row, reason: string, retire: boolean): Promise<void> {
    if (retire && row.vehicle.status !== 'MAINTENANCE') throw problems.conflict('INVALID_TRANSITION', 'Chỉ thanh lý qua lệnh khi xe đang bảo dưỡng');
    await this.save(row, { status: 'CANCELLED', cancel_reason: reason }, 'CANCEL', { transition: retire ? 'M08' : 'M07', reason });
    await tx.vehicleScheduleHold.updateMany({ where: { maintenance_order_id: row.id, is_active: true }, data: { is_active: false } });
    if (row.vehicle.status !== 'MAINTENANCE') return;
    await this.moveVehicle(tx, row.vehicle, retire ? 'RETIRED' : 'CLEANING', retire ? 'V15' : 'V12', { maintenanceOrderId: row.id });
    if (!retire) return;
    for (const order of await tx.rentalOrder.findMany({ where: { vehicle_id: row.vehicle_id, status: 'CONFIRMED' }, select: { id: true } })) {
      await this.notifySwap(tx, row.vehicle.managing_branch_id, order.id);
    }
  }

  // Quyết định cờ lệnh liên tiếp (BR-S32).
  async decide(scope: AccessScope, id: string, ifMatch: string | undefined, dto: DecideMaintenanceDto): Promise<MaintenanceDecisionResult> {
    const reason = dto.reason.trim();
    if (reason.length < 3) throw problems.validation([{ field: 'reason', code: 'TOO_SHORT' }]);
    return this.db.run(async (tx) => {
      const row = await this.locked(scope, id, ifMatch, 'decision', OPEN_STATES);
      if (!this.flagged(row, await this.factsFor([row]))) throw problems.conflict('INVALID_TRANSITION', 'Lệnh không có cờ chờ quyết định');
      const rom = await tx.account.findUniqueOrThrow({ where: { id: scope.accountId }, select: { full_name: true } });
      const payload = { decision: dto.decision, reason, byName: rom.full_name, at: this.clock.now().toISOString() };
      if (dto.decision === 'RETIRE') {
        // Ghi quyết định trên cùng lần đổi phiên bản với việc hủy lệnh.
        await this.audit.record({ action: 'CHAIN_DECISION', entityType: 'MaintenanceOrder', entityId: id, entityVersion: row.version, branchId: row.vehicle.managing_branch_id, payload });
        await this.terminate(tx, row, reason, true);
      } else {
        await this.save(row, {}, 'CHAIN_DECISION', payload);
      }
      const view = await this.detail(scope, id);
      return { maintenanceOrder: view, vehicle: { id: view.vehicleId, status: view.vehicleStatus } };
    });
  }
}
