import { Injectable } from '@nestjs/common';
import type { Vehicle, VehicleDocument, VehicleType } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch, etagOf } from '../../platform/occ';
import { type Page, pageWindow } from '../../platform/pagination';
import { problems, type ProblemDetail } from '../../platform/problem';
import { isVnDate, parseInstant, vnDateOf } from '../../platform/vn-date';
import { periodicDue } from '../maintenance/periodic';
import { vehicleRecovery } from './vehicle-recovery';
import { DOCUMENT_TYPES, EXPIRING_TYPES, type AddDocumentDto, type CreateVehicleDto, type ListVehiclesQuery, type ReadingsDto, type ScheduleQuery, type UpdateVehicleDto, type VehicleDocumentView, type VehicleSchedule, type VehicleView } from './vehicles.dto';

type Row = Vehicle & { documents: VehicleDocument[]; model: { brand: string; model_name: string; vehicle_type: VehicleType } };
const INCLUDE = { documents: { orderBy: { valid_until: 'asc' as const } }, model: { select: { brand: true, model_name: true, vehicle_type: true } } };

const dateOnly = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
// Mỗi loại giấy tờ giữ lịch sử nhiều kỳ: hạn của một loại là hạn của bản xa nhất (bản không hạn thì không hết),
// hạn của xe là loại hết sớm nhất.
const nearestExpiry = (documents: VehicleDocument[]): Date | null => {
  const byType = new Map<string, number>();
  for (const d of documents) byType.set(d.doc_type, Math.max(byType.get(d.doc_type) ?? 0, d.valid_until?.getTime() ?? Infinity));
  const nearest = Math.min(...byType.values());
  return Number.isFinite(nearest) ? new Date(nearest) : null;
};
const normalizePlate = (p: string): string => p.trim().toUpperCase();

@Injectable()
export class VehiclesService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  private docView(d: VehicleDocument): VehicleDocumentView {
    return { id: d.id, docType: d.doc_type, docNumber: d.doc_number, issuedAt: dateOnly(d.issued_at), validUntil: dateOnly(d.valid_until) };
  }

  private async lostVehicles(tx: Tx, rows: Row[]) {
    const ids = rows.filter((v) => v.status === 'OUT_OF_SERVICE' || v.status === 'RETIRED').map((v) => v.id);
    const events = ids.length ? await tx.auditEvent.findMany({
      where: { entity_type: 'Vehicle', action: 'CONFIRM_LOSS', entity_id: { in: ids } }, select: { entity_id: true },
    }) : [];
    return new Set(events.map((e) => e.entity_id));
  }

  private view(v: Row, maintenanceDue: boolean, unrecoverable: boolean, allowedActions: string[]): VehicleView {
    return {
      id: v.id, plate: v.plate_number, vin: v.vin, color: v.color, modelId: v.model_id, modelName: `${v.model.brand} ${v.model.model_name}`, branchId: v.managing_branch_id,
      maintenanceDue, unrecoverable, status: v.status, odo: v.odometer, commissionedAt: v.commissioned_at.toISOString(), retiredAt: v.retired_at?.toISOString() ?? null,
      docsExpireAt: dateOnly(nearestExpiry(v.documents)), documents: v.documents.map((d) => this.docView(d)), version: v.version, etag: etagOf(v.version), allowedActions,
    };
  }

  /**
   * D-63: lệnh người gọi được thực hiện ở trạng thái hiện tại, tính theo vai trò và các guard trạng thái đã có.
   * Điều kiện về dữ liệu (giấy tờ còn hạn...) không tính ở đây: lệnh vẫn có trong danh sách và máy chủ trả 422 kèm lý do.
   */
  private async actionsOf(scope: AccessScope, rows: Row[], tx: Tx = this.db.client, lost?: Set<string | null>): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>(rows.map((v) => [v.id, []]));
    const rom = scope.activeRole === 'ROM';
    if (!rom && scope.activeRole !== 'NVVH') return result;
    const relevant = rows.filter((v) => v.status === 'OUT_OF_SERVICE' || v.status === 'IN_USE');
    const orders = relevant.length ? await tx.rentalOrder.findMany({
      where: { vehicle_id: { in: relevant.map((v) => v.id) }, status: { in: ['IN_PROGRESS', 'OVERDUE'] } }, select: { id: true, vehicle_id: true },
    }) : [];
    const active = new Map(orders.map((o) => [o.vehicle_id, o.id]));
    for (const v of relevant) {
      const actions = result.get(v.id)!;
      const orderId = active.get(v.id);
      if (v.status === 'IN_USE') {
        if (orderId) actions.push('out-of-service');
        continue;
      }
      if (!rom) continue;
      const recovery = orderId ? await vehicleRecovery(tx, v.id, orderId) : undefined;
      if (!v.activated_at) actions.push('activate');
      else if (!orderId && !(lost ?? await this.lostVehicles(tx, [v])).has(v.id)) actions.push('restore');
      if (orderId && recovery && !recovery.recoveredAt) actions.push('recover');
      if (!(orderId && recovery?.recoveredAt)) actions.push('retire');
    }
    return result;
  }

  private async detailView(v: Row, scope: AccessScope, tx: Tx = this.db.client): Promise<VehicleView> {
    const lost = await this.lostVehicles(tx, [v]);
    const actions = await this.actionsOf(scope, [v], tx, lost);
    return this.view(v, (await periodicDue(this.db.client, { ids: [v.id] })).length > 0, lost.has(v.id), actions.get(v.id)!);
  }

  private load(id: string, tx: Tx = this.db.client) {
    return tx.vehicle.findUnique({ where: { id }, include: INCLUDE });
  }

  // Truy cập theo mã vẫn qua kiểm tra chi nhánh: mã đoán được nên không dựa vào việc ẩn mã (NFR-01).
  private async loadScoped(id: string, scope: AccessScope, tx: Tx = this.db.client): Promise<Row> {
    const v = await this.load(id, tx);
    if (!v) throw problems.notFound('Không có phương tiện');
    if (!canAccessBranch(scope, v.managing_branch_id)) throw problems.forbidden('Phương tiện thuộc chi nhánh khác');
    return v;
  }

  async schedule(scope: AccessScope, query: ScheduleQuery): Promise<VehicleSchedule> {
    if (!canAccessBranch(scope, query.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const from = parseInstant(query.from);
    const to = parseInstant(query.to);
    if (!from || !to || to <= from) throw problems.validation([{ field: !from ? 'from' : 'to', code: 'INVALID_VALUE' }]);
    const vehicles = await this.db.client.vehicle.findMany({
      where: { managing_branch_id: query.branchId },
      orderBy: { plate_number: 'asc' },
      select: {
        id: true, plate_number: true, status: true, model: { select: { brand: true, model_name: true } },
        schedule_holds: {
          where: { is_active: true, start_at: { lt: to }, end_at: { gt: from } },
          orderBy: { start_at: 'asc' },
          select: {
            start_at: true, end_at: true,
            rental_order: { select: { id: true, status: true, return_at: true, actual_return_at: true, pickup_branch_id: true, return_branch_id: true } },
            maintenance_order: { select: { id: true, status: true } },
          },
        },
      },
    });
    return {
      from: from.toISOString(), to: to.toISOString(),
      items: vehicles.map((v) => ({
        vehicle: { id: v.id, plate: v.plate_number, modelName: `${v.model.brand} ${v.model.model_name}`, status: v.status },
        bookings: v.schedule_holds.flatMap(({ rental_order: order, start_at, end_at }) =>
          order && (canAccessBranch(scope, order.pickup_branch_id) || canAccessBranch(scope, order.return_branch_id))
            ? [{ orderId: order.id, status: order.status, from: start_at.toISOString(), to: end_at.toISOString(), returnAt: (order.actual_return_at ?? order.return_at).toISOString() }] : []),
        maintenance: v.schedule_holds.flatMap(({ maintenance_order: job, start_at, end_at }) =>
          job ? [{ ...job, from: start_at.toISOString(), to: end_at.toISOString() }] : []),
      })),
    };
  }

  async list(scope: AccessScope, query: ListVehiclesQuery): Promise<Page<VehicleView>> {
    if (query.branchId && !canAccessBranch(scope, query.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const { page, pageSize, skip, take } = pageWindow(query);
    const scoped = branchFilter(scope);
    const where = {
      ...(query.branchId ? { managing_branch_id: query.branchId } : scoped && { managing_branch_id: scoped }),
      ...(query.status && { status: { in: query.status.split(',').map((s) => s.trim()).filter(Boolean) } }),
      ...(query.modelId && { model_id: query.modelId }),
      ...(query.q && { plate_number: { contains: query.q.trim(), mode: 'insensitive' as const } }),
    };
    const [total, rows] = await Promise.all([
      this.db.client.vehicle.count({ where }),
      this.db.client.vehicle.findMany({ where, include: INCLUDE, orderBy: { plate_number: 'asc' }, skip, take }),
    ]);
    const due = new Set((await periodicDue(this.db.client, { ids: rows.map((r) => r.id) })).map((v) => v.id));
    const lost = await this.lostVehicles(this.db.client, rows);
    const actions = await this.actionsOf(scope, rows, this.db.client, lost);
    return { items: rows.map((r) => this.view(r, due.has(r.id), lost.has(r.id), actions.get(r.id)!)), meta: { total, page, pageSize } };
  }

  async get(scope: AccessScope, id: string): Promise<VehicleView> {
    return this.detailView(await this.loadScoped(id, scope), scope);
  }

  async create(scope: AccessScope, dto: CreateVehicleDto): Promise<VehicleView> {
    if (!canAccessBranch(scope, dto.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const plate = normalizePlate(dto.plate);
    return this.db.run(async (tx) => {
      const [model, branch] = await Promise.all([tx.vehicleModel.findUnique({ where: { id: dto.modelId }, select: { id: true } }), tx.branch.findUnique({ where: { id: dto.branchId }, select: { id: true } })]);
      const errors: ProblemDetail[] = [];
      if (!model) errors.push({ field: 'modelId', code: 'INVALID_VALUE' });
      if (!branch) errors.push({ field: 'branchId', code: 'INVALID_VALUE' });
      if (errors.length > 0) throw problems.validation(errors);
      if (await tx.vehicle.findFirst({ where: { plate_number: plate }, select: { id: true } })) throw problems.conflict('PLATE_ALREADY_EXISTS', 'Biển số đã có trong hồ sơ');
      if (await tx.vehicle.findFirst({ where: { vin: dto.vin.toUpperCase() }, select: { id: true } })) throw problems.conflict('VIN_ALREADY_EXISTS', 'Số khung đã có trong hồ sơ');
      // D-09: xe mới ngưng khai thác cho tới khi có giấy tờ còn hạn và được đưa vào khai thác (V01).
      const created = await tx.vehicle.create({
        data: { vin: dto.vin.toUpperCase(), plate_number: plate, color: dto.color?.trim() ?? null, status: 'OUT_OF_SERVICE', odometer: dto.odo ?? 0, commissioned_at: this.clock.now(), managing_branch_id: dto.branchId, model_id: dto.modelId },
      });
      await this.audit.record({ action: 'CREATE', entityType: 'Vehicle', entityId: created.id, entityVersion: 1, toState: 'OUT_OF_SERVICE', branchId: dto.branchId, payload: { odometer: created.odometer } });
      return this.detailView((await this.load(created.id, tx))!, scope, tx);
    });
  }

  async update(scope: AccessScope, id: string, dto: UpdateVehicleDto, ifMatch: string | undefined): Promise<VehicleView> {
    return this.db.run(async (tx) => {
      await this.db.lock('vehicle', [id]);
      const cur = await this.loadScoped(id, scope, tx);
      assertIfMatch(ifMatch, cur.version);
      if (cur.status === 'RETIRED') throw problems.conflict('INVALID_TRANSITION', 'Phương tiện đã thanh lý, chỉ phục vụ tra cứu');
      const plate = dto.plate === undefined ? undefined : normalizePlate(dto.plate);
      const vin = dto.vin?.toUpperCase();
      if (plate && plate !== cur.plate_number && (await tx.vehicle.findFirst({ where: { plate_number: plate }, select: { id: true } }))) throw problems.conflict('PLATE_ALREADY_EXISTS', 'Biển số đã có trong hồ sơ');
      if (vin && vin !== cur.vin && (await tx.vehicle.findFirst({ where: { vin }, select: { id: true } }))) throw problems.conflict('VIN_ALREADY_EXISTS', 'Số khung đã có trong hồ sơ');
      const updated = await tx.vehicle.update({
        where: { id },
        data: { ...(plate && { plate_number: plate }), ...(vin && { vin }), ...(dto.color !== undefined && { color: dto.color.trim() || null }), version: { increment: 1 } },
      });
      await this.audit.record({ action: 'UPDATE', entityType: 'Vehicle', entityId: id, entityVersion: updated.version, branchId: cur.managing_branch_id });
      return this.detailView((await this.load(id, tx))!, scope, tx);
    });
  }

  async addDocument(scope: AccessScope, id: string, dto: AddDocumentDto): Promise<VehicleDocumentView> {
    const errors: ProblemDetail[] = [];
    for (const field of ['issuedAt', 'validUntil'] as const) {
      if (dto[field] !== undefined && !isVnDate(dto[field])) errors.push({ field, code: 'INVALID_DATE' });
    }
    if (EXPIRING_TYPES.includes(dto.docType) && dto.validUntil === undefined) errors.push({ field: 'validUntil', code: 'REQUIRED' });
    if (errors.length === 0 && dto.issuedAt && dto.validUntil && dto.validUntil < dto.issuedAt) errors.push({ field: 'validUntil', code: 'BEFORE_FROM' });
    if (errors.length > 0) throw problems.validation(errors);
    return this.db.run(async (tx) => {
      const v = await this.loadScoped(id, scope, tx);
      if (v.status === 'RETIRED') throw problems.conflict('INVALID_TRANSITION', 'Phương tiện đã thanh lý');
      const doc = await tx.vehicleDocument.create({
        data: { vehicle_id: id, doc_type: dto.docType, doc_number: dto.docNumber.trim(), issued_at: dto.issuedAt ? new Date(dto.issuedAt) : null, valid_until: dto.validUntil ? new Date(dto.validUntil) : null },
      });
      await this.audit.record({ action: 'ADD_DOCUMENT', entityType: 'Vehicle', entityId: id, branchId: v.managing_branch_id, payload: { docType: dto.docType, validUntil: dto.validUntil ?? null } });
      return this.docView(doc);
    });
  }

  // Số km chỉ tăng; mức năng lượng không có cột lưu (D-44).
  async recordReadings(scope: AccessScope, id: string, dto: ReadingsDto, ifMatch: string | undefined): Promise<VehicleView> {
    return this.db.run(async (tx) => {
      await this.db.lock('vehicle', [id]);
      const v = await this.loadScoped(id, scope, tx);
      assertIfMatch(ifMatch, v.version);
      if (dto.odo !== undefined && dto.odo < v.odometer) throw problems.validation([{ field: 'odo', code: 'LESS_THAN_PREVIOUS' }]);
      const updated = await tx.vehicle.update({ where: { id }, data: { ...(dto.odo !== undefined && { odometer: dto.odo }), version: { increment: 1 } } });
      await this.audit.record({ action: 'READINGS', entityType: 'Vehicle', entityId: id, entityVersion: updated.version, branchId: v.managing_branch_id, payload: { odometer: updated.odometer, ...(dto.energyLevel !== undefined && { energyLevel: dto.energyLevel }) } });
      return this.detailView(await this.loadScoped(id, scope, tx), scope, tx);
    });
  }

  async documents(scope: AccessScope, id: string): Promise<VehicleDocumentView[]> {
    return (await this.loadScoped(id, scope)).documents.map((d) => this.docView(d));
  }

  // D-29: mỗi loại bắt buộc có ít nhất một bản còn hiệu lực (đăng kiểm chỉ với ô tô, BR-L07). Khớp
  // fn_vehicle_docs_valid của nhóm để trả 422 kèm loại thiếu thay vì lỗi trigger.
  private documentErrors(v: Row): ProblemDetail[] {
    const today = vnDateOf(this.clock.now());
    const required = DOCUMENT_TYPES.filter((type) => type !== 'TECHNICAL_INSPECTION' || v.model.vehicle_type === 'CAR');
    return required.flatMap((type) => {
      const issued = v.documents.filter((d) => d.doc_type === type && (!d.issued_at || dateOnly(d.issued_at)! <= today));
      if (issued.some((d) => !d.valid_until || dateOnly(d.valid_until)! >= today)) return [];
      return [{ code: issued.length === 0 ? 'VEHICLE_DOCUMENTS_INVALID' : 'DOCUMENT_EXPIRED', target: type }];
    });
  }

  private async transition(scope: AccessScope, id: string, ifMatch: string | undefined, code: string, rule: (v: Row) => { to: string; extra?: object }, action: string): Promise<VehicleView> {
    return this.db.run(async (tx) => {
      await this.db.lock('vehicle', [id]);
      const v = await this.loadScoped(id, scope, tx);
      assertIfMatch(ifMatch, v.version);
      const { to, extra } = rule(v);
      if (code === 'V14' || code === 'V16') {
        const active = await tx.rentalOrder.findFirst({
          where: { vehicle_id: v.id, status: { in: ['IN_PROGRESS', 'OVERDUE'] } }, select: { id: true },
        });
        if (code === 'V14' && (await this.lostVehicles(tx, [v])).has(v.id)) throw problems.conflict('INVALID_TRANSITION', 'Xe đã xác nhận mất, chỉ có thể thanh lý');
        if (active && code === 'V14') {
          throw problems.guardFailed('Phải nhận lại xe của đơn đang mở', [{ code: 'ACTIVE_RENTAL', target: 'vehicle' }]);
        }
        if (active && (await vehicleRecovery(tx, v.id, active.id))?.recoveredAt) {
          throw problems.conflict('INVALID_TRANSITION', 'Xe đã thu hồi đang chờ nhận lại, không thể thanh lý');
        }
      }
      const updated = await tx.vehicle.update({ where: { id }, data: { status: to, version: { increment: 1 }, ...extra } });
      await this.audit.record({ action, entityType: 'Vehicle', entityId: id, entityVersion: updated.version, fromState: v.status, toState: to, branchId: v.managing_branch_id, payload: { transition: code, ...(code === 'V01' && { odometer: updated.odometer }) } });
      return this.detailView((await this.load(id, tx))!, scope, tx);
    });
  }

  // V01: đưa vào khai thác lần đầu (xe chưa từng AVAILABLE); trigger của nhóm cũng kiểm giấy tờ khi chuyển sang AVAILABLE.
  async activate(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<VehicleView> {
    return this.transition(scope, id, ifMatch, 'V01', (v) => {
      if (v.status !== 'OUT_OF_SERVICE' || v.activated_at) throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "activate" từ ${v.status}`);
      const errors = this.documentErrors(v);
      if (errors.length > 0) throw problems.guardFailed('Giấy tờ xe chưa còn hiệu lực', errors);
      return { to: 'AVAILABLE' };
    }, 'ACTIVATE');
  }

  // V14: xe ngưng khai thác (đã từng khai thác) về kiểm tra sẵn sàng khi giấy tờ đã hợp lệ.
  async restore(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<VehicleView> {
    return this.transition(scope, id, ifMatch, 'V14', (v) => {
      if (v.status !== 'OUT_OF_SERVICE' || !v.activated_at) throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "restore" từ ${v.status}`);
      const errors = this.documentErrors(v);
      if (errors.length > 0) throw problems.guardFailed('Giấy tờ xe chưa còn hiệu lực', errors);
      return { to: 'CLEANING' };
    }, 'RESTORE');
  }

  // V16: thanh lý, không đảo ngược; xe đang bảo dưỡng thì thanh lý bằng hủy lệnh bảo dưỡng (M08, P6).
  async retire(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<VehicleView> {
    const now = this.clock.now();
    return this.transition(scope, id, ifMatch, 'V16', (v) => {
      if (v.status !== 'OUT_OF_SERVICE') throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "retire" từ ${v.status}`);
      return { to: 'RETIRED', extra: { retired_at: now } };
    }, 'RETIRE');
  }
}
