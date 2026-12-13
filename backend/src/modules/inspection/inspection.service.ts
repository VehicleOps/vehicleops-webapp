import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { problems, type ProblemDetail } from '../../platform/problem';
import { FilesService } from '../files/files.service';
import { reservedForOrder } from '../fleet/vehicle-reservation';
import { IncidentService } from '../incident/incident.service';
import { GROUPS, type Difference, type DiffView, type Group, type InspectionView, type OpenInspectionDto, type SectionDto, type SectionView } from './inspection.dto';

// Ý kiến của khách lưu ở nhóm "xác nhận của khách" (BR-S08 nhóm 6, ERD-14), không phải một trong sáu nhóm ghi nhận.
const VEHICLE_ITEM = 'PHUONG_TIEN_BAN_GIAO';
export const CUSTOMER_ITEM = 'XAC_NHAN_KHACH';
const MIN_PHOTOS: Partial<Record<Group, number>> = { ODO: 1, NGOAI_THAT: 4 };
const VOIDABLE = ['IN_PROGRESS', 'RECORDED'];

const INCLUDE = {
  items: true,
  photos: { select: { item_code: true, file: { select: { id: true, object_key: true, checksum: true } } }, orderBy: { id: 'asc' } },
  rental_order: { select: { customer_id: true, pickup_branch_id: true, return_branch_id: true } },
} satisfies Prisma.InspectionInclude;
type Row = Prisma.InspectionGetPayload<{ include: typeof INCLUDE }>;

@Injectable()
export class InspectionService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService, private readonly files: FilesService, private readonly incidents: IncidentService) {}

  private sections(row: Row): Record<string, SectionView> {
    const out: Record<string, SectionView> = {};
    for (const group of GROUPS) {
      if (!row.items.some((i) => i.item_code === group)) continue;
      out[group] = {
        items: row.items.filter((i) => i.item_code.startsWith(`${group}.`)).map((i) => ({ code: i.item_code.slice(group.length + 1), condition: i.result, ...(i.note && { note: i.note }) })),
        photoFileIds: row.photos.filter((p) => p.item_code === group).map((p) => p.file.id),
        ...(group === 'ODO' && { odo: row.odometer }),
        ...(group === 'NHIEN_LIEU' && { energyLevel: row.energy_level }),
      };
    }
    return out;
  }

  private allowedActions(scope: AccessScope, row: Row): string[] {
    if (scope.activeRole === 'ROM') return this.awaitsManager(row) ? ['confirm-with-objection', 'request-revision'] : [];
    if (scope.activeRole !== 'NVVH') return [];
    const actions: string[] = [];
    // Đang chờ ROM: khách vẫn có thể đổi ý xác nhận, nhưng không phản đối lại để khỏi rút biên bản khỏi Hộp thư.
    if (this.escalated(row)) return row.status === 'RECORDED' ? ['confirm', 'void'] : VOIDABLE.includes(row.status) ? ['void'] : [];
    if (row.status === 'IN_PROGRESS') actions.push('submit');
    if (row.status === 'RECORDED') actions.push('confirm', 'dispute');
    if (VOIDABLE.includes(row.status)) {
      actions.push('void');
      if (row.items.some((i) => i.item_code === CUSTOMER_ITEM && i.result === 'OBJECTED')) actions.push('escalate');
    }
    return actions;
  }

  // Biên bản nhận lại khách không đồng ý và nhân viên đã báo quản lý (BR-S34).
  private awaitsManager(row: Row): boolean {
    return row.inspection_type === 'RETURN' && row.status === 'RECORDED' && this.escalated(row);
  }

  private escalated(row: Row): boolean {
    return row.items.some((i) => i.item_code === CUSTOMER_ITEM && i.result === 'ESCALATED');
  }

  private view(scope: AccessScope, row: Row): InspectionView {
    const sections = this.sections(row);
    const customer = row.items.find((i) => i.item_code === CUSTOMER_ITEM);
    return {
      id: row.id, rentalOrderId: row.rental_order_id, type: row.inspection_type, status: row.status, version: row.version,
      handoverVehicle: scope.audience === 'customer' && !row.confirmed_at ? null : row.items.find((i) => i.item_code === VEHICLE_ITEM)?.note ?? null,
      groups: Object.keys(sections), sections,
      objection: customer?.note ? { reason: customer.note } : null, escalated: customer?.result === 'ESCALATED',
      voidReason: row.void_reason, customerSignatureFileId: row.photos.find((p) => p.item_code === CUSTOMER_ITEM)?.file.id ?? null, allowedActions: this.allowedActions(scope, row),
    };
  }

  private async find(id: string): Promise<Row> {
    const row = await this.db.client.inspection.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw problems.notFound('Không có biên bản');
    return row;
  }

  private branchOf(row: Row): string {
    return row.inspection_type === 'PICKUP' ? row.rental_order.pickup_branch_id : row.rental_order.return_branch_id;
  }

  // Khách chỉ xem biên bản đã được gửi cho mình (C-60).
  async get(scope: AccessScope, id: string): Promise<InspectionView> {
    return this.view(scope, await this.visible(scope, id));
  }

  private async visible(scope: AccessScope, id: string): Promise<Row> {
    const row = await this.find(id);
    const allowed = scope.audience === 'customer'
      ? row.rental_order.customer_id === scope.customerId && !['IN_PROGRESS', 'VOIDED'].includes(row.status)
      : canAccessBranch(scope, row.rental_order.pickup_branch_id) || canAccessBranch(scope, row.rental_order.return_branch_id);
    if (!allowed) throw problems.forbidden('Biên bản ngoài phạm vi');
    return row;
  }

  private async lockForWrite(scope: AccessScope, id: string, ifMatch: string | undefined, ifMatchRequired: boolean): Promise<Row> {
    await this.db.lock('inspection', [id]);
    const row = await this.find(id);
    if (!canAccessBranch(scope, this.branchOf(row))) throw problems.forbidden('Biên bản thuộc chi nhánh khác');
    if (ifMatchRequired || ifMatch) assertIfMatch(ifMatch, row.version);
    return row;
  }

  private assertStatus(row: Row, command: string, from: string[]): void {
    if (!from.includes(row.status)) throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "${command}" từ ${row.status}`);
  }

  private async transition(tx: Tx, scope: AccessScope, row: Row, data: Prisma.InspectionUncheckedUpdateInput, action: string, transition: string, extra: Record<string, unknown> = {}): Promise<InspectionView> {
    const updated = await tx.inspection.update({ where: { id: row.id }, data: { ...data, version: { increment: 1 } } });
    await this.audit.record({ action, entityType: 'Inspection', entityId: row.id, entityVersion: updated.version, fromState: row.status, toState: updated.status, branchId: row.branch_id, payload: { transition, ...extra } });
    return this.view(scope, await this.find(row.id));
  }

  // K01. Mã do thiết bị sinh: gửi lại cùng mã trả bản ghi đã có.
  async open(scope: AccessScope, id: string, dto: OpenInspectionDto): Promise<{ created: boolean; view: InspectionView }> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [dto.rentalOrderId]);
      const existing = await tx.inspection.findUnique({ where: { id }, include: INCLUDE });
      if (existing) {
        if (existing.performed_by_staff_id !== scope.accountId || existing.rental_order_id !== dto.rentalOrderId || existing.inspection_type !== dto.type) {
          throw problems.forbidden('Mã biên bản đã được dùng');
        }
        return { created: false, view: this.view(scope, existing) };
      }
      const order = await tx.rentalOrder.findUnique({ where: { id: dto.rentalOrderId }, include: { vehicle: { select: { status: true, odometer: true, plate_number: true, model: { select: { brand: true, model_name: true } } } } } });
      if (!order) throw problems.validation([{ field: 'rentalOrderId', code: 'UNKNOWN' }]);
      const pickup = dto.type === 'PICKUP';
      const branchId = pickup ? order.pickup_branch_id : order.return_branch_id;
      if (!canAccessBranch(scope, branchId)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      const ready = pickup
        ? order.status === 'CONFIRMED' && order.vehicle?.status === 'RESERVED' && await reservedForOrder(tx, order.vehicle_id!, order.id)
        : order.status === 'RETURNED';
      if (!ready) throw problems.conflict('INVALID_TRANSITION', 'Đơn hoặc xe chưa ở trạng thái lập biên bản được');
      if (await tx.inspection.count({ where: { rental_order_id: order.id, inspection_type: dto.type, status: { not: 'VOIDED' } } })) {
        throw problems.conflict('INSPECTION_ALREADY_EXISTS', 'Đơn đã có biên bản loại này');
      }
      // Số km nhận lại không được nhỏ hơn lúc bàn giao (trigger của nhóm).
      const floor = pickup ? 0 : ((await tx.inspection.findFirst({ where: { rental_order_id: order.id, inspection_type: 'PICKUP', void_reason: null }, select: { odometer: true } }))?.odometer ?? 0);
      await tx.inspection.create({
        data: {
          id, rental_order_id: order.id, vehicle_id: order.vehicle_id!, branch_id: branchId, performed_by_staff_id: scope.accountId,
          ...(pickup && { items: { create: { item_code: VEHICLE_ITEM, result: 'RECORDED',
            note: `${order.vehicle!.model.brand} ${order.vehicle!.model.model_name} · ${order.vehicle!.plate_number}` } } }),
          inspection_type: dto.type, odometer: Math.max(order.vehicle!.odometer, floor), energy_level: 0, status: 'IN_PROGRESS', started_at: this.clock.now(),
        },
      });
      await this.audit.record({ action: 'OPEN', entityType: 'Inspection', entityId: id, entityVersion: 1, toState: 'IN_PROGRESS', branchId, payload: { transition: 'K01' } });
      return { created: true, view: this.view(scope, await this.find(id)) };
    });
  }

  // Ghi đè trọn nhóm: gửi lại từ hàng đợi ngoại tuyến cho cùng kết quả.
  async writeSection(scope: AccessScope, id: string, group: Group, dto: SectionDto, ifMatch: string | undefined): Promise<InspectionView> {
    const codes = dto.items.map((i) => i.code);
    if (new Set(codes).size !== codes.length) throw problems.validation([{ field: 'items', code: 'DUPLICATE' }]);
    if (group === 'ODO' && dto.odo === undefined) throw problems.validation([{ field: 'odo', code: 'REQUIRED' }]);
    if (group === 'NHIEN_LIEU' && dto.energyLevel === undefined) throw problems.validation([{ field: 'energyLevel', code: 'REQUIRED' }]);
    return this.db.run(async (tx) => {
      const row = await this.lockForWrite(scope, id, ifMatch, false);
      if (row.performed_by_staff_id !== scope.accountId) throw problems.forbidden('Chỉ người lập được ghi các nhóm thông tin');
      this.assertStatus(row, 'sections', ['IN_PROGRESS']);
      if (group === 'ODO' && row.inspection_type === 'RETURN') {
        const pickup = await tx.inspection.findFirst({ where: { rental_order_id: row.rental_order_id, inspection_type: 'PICKUP', void_reason: null }, select: { odometer: true } });
        if (pickup && dto.odo! < pickup.odometer) throw problems.guardFailed('Số km nhận lại nhỏ hơn lúc bàn giao', [{ code: 'ODOMETER_BELOW_PICKUP', target: 'odo' }]);
      }
      const photos = await this.files.attach(scope, 'INSPECTION_PHOTO', [...dto.photoFileIds, ...dto.items.flatMap((i) => i.photoFileIds ?? [])]);
      const mine = { inspection_id: id, OR: [{ item_code: group }, { item_code: { startsWith: `${group}.` } }] };
      // Trigger của nhóm chặn xóa mục còn ảnh nên xóa ảnh trước.
      await tx.inspectionPhoto.deleteMany({ where: mine });
      await tx.inspectionItem.deleteMany({ where: mine });
      await tx.inspectionItem.createMany({
        data: [
          { inspection_id: id, item_code: group, result: 'RECORDED' },
          ...dto.items.map((i) => ({ inspection_id: id, item_code: `${group}.${i.code}`, result: i.condition, note: i.note?.trim() || null })),
        ],
      });
      const now = this.clock.now();
      if (photos.length > 0) await tx.inspectionPhoto.createMany({ data: photos.map((object_key) => ({ inspection_id: id, item_code: group, object_key, uploaded_at: now })) });
      await tx.inspection.update({ where: { id }, data: { ...(group === 'ODO' && { odometer: dto.odo }), ...(group === 'NHIEN_LIEU' && { energy_level: dto.energyLevel }), version: { increment: 1 } } });
      return this.view(scope, await this.find(id));
    });
  }

  private assertComplete(row: Row): void {
    const sections = this.sections(row);
    const errors: ProblemDetail[] = [];
    for (const group of GROUPS) {
      const s = sections[group];
      const damaged = s?.items.filter((i) => i.condition === 'DAMAGED') ?? [];
      const complete = s && s.photoFileIds.length >= (MIN_PHOTOS[group] ?? (damaged.length > 0 ? 1 : 0)) && damaged.every((i) => (i.note?.length ?? 0) >= 3);
      if (!complete) errors.push({ code: 'INSPECTION_INCOMPLETE', target: group });
    }
    if (errors.length > 0) throw problems.guardFailed('Biên bản chưa đủ thông tin (BR-S08)', errors);
  }

  // K02. Ảnh được đọc từ kho trước giao dịch; If-Match bảo đảm không nhóm nào bị ghi lại ở giữa.
  async submit(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<InspectionView> {
    const current = await this.find(id);
    if (canAccessBranch(scope, this.branchOf(current))) {
      await this.files.verifyUploaded(current.photos.filter((p) => !p.file.checksum).map((p) => p.file.object_key));
    }
    return this.db.run(async (tx) => {
      const row = await this.lockForWrite(scope, id, ifMatch, true);
      this.assertStatus(row, 'submit', ['IN_PROGRESS']);
      this.assertComplete(row);
      return this.transition(tx, scope, row, { status: 'RECORDED', recorded_at: this.clock.now() }, 'SUBMIT', 'K02');
    });
  }

  // K03: khách không đồng ý trên thiết bị của NVVH.
  async dispute(scope: AccessScope, id: string, ifMatch: string | undefined, reason: string): Promise<InspectionView> {
    return this.db.run(async (tx) => {
      const row = await this.lockForWrite(scope, id, ifMatch, true);
      this.assertStatus(row, 'dispute', ['RECORDED']);
      if (this.escalated(row)) throw problems.conflict('INVALID_TRANSITION', 'Biên bản đang chờ quản lý quyết định');
      const key = { inspection_id: id, item_code: CUSTOMER_ITEM };
      const data = { result: 'OBJECTED', note: reason.trim() };
      await tx.inspectionItem.upsert({ where: { inspection_id_item_code: key }, create: { ...key, ...data }, update: data });
      return this.transition(tx, scope, row, { status: 'IN_PROGRESS', recorded_at: null }, 'DISPUTE', 'K03');
    });
  }

  // Báo quản lý thay cho ghi bổ sung: chốt lại nội dung (K02) để K07 đi đúng từ RECORDED như bảng FSM, rồi vào Hộp thư của ROM.
  async escalate(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<InspectionView> {
    return this.db.run(async (tx) => {
      const row = await this.lockForWrite(scope, id, ifMatch, true);
      if (!this.allowedActions(scope, row).includes('escalate')) throw problems.conflict('INVALID_TRANSITION', 'Chỉ báo quản lý khi khách đã phản đối biên bản');
      this.assertComplete(row);
      await tx.inspectionItem.update({ where: { inspection_id_item_code: { inspection_id: id, item_code: CUSTOMER_ITEM } }, data: { result: 'ESCALATED' } });
      return this.transition(tx, scope, row, { status: 'RECORDED', recorded_at: this.clock.now() }, 'ESCALATE', 'K02');
    });
  }

  // K06 do người lập hoặc đồng nghiệp cùng chi nhánh.
  async void(scope: AccessScope, id: string, ifMatch: string | undefined, reason: string): Promise<InspectionView> {
    return this.db.run(async (tx) => {
      const row = await this.lockForWrite(scope, id, ifMatch, true);
      this.assertStatus(row, 'void', VOIDABLE);
      return this.transition(tx, scope, row, { status: 'VOIDED', void_reason: reason.trim() }, 'VOID', 'K06');
    });
  }

  // K04; gọi trong giao dịch của lệnh giao hoặc nhận xe, sau khi đã khóa đơn, cọc và xe.
  async confirm(tx: Tx, scope: AccessScope, id: string, ifMatch: string | undefined, signatureFileId: string): Promise<{ id: string; type: string; status: string; version: number }> {
    const row = await this.lockForWrite(scope, id, ifMatch, true);
    this.assertStatus(row, 'confirm', ['RECORDED']);
    const [object_key] = await this.files.attach(scope, 'SIGNATURE', [signatureFileId], 'customerSignatureFileId');
    const key = { inspection_id: id, item_code: CUSTOMER_ITEM };
    await tx.inspectionItem.upsert({ where: { inspection_id_item_code: key }, create: { ...key, result: 'CONFIRMED' }, update: { result: 'CONFIRMED' } });
    await tx.inspectionPhoto.create({ data: { ...key, object_key: object_key!, uploaded_at: this.clock.now() } });
    const view = await this.transition(tx, scope, row, { status: 'CONFIRMED', confirmed_at: this.clock.now() }, 'CONFIRM', 'K04');
    return { id, type: view.type, status: view.status, version: view.version };
  }

  // K07: ROM xác nhận biên bản nhận lại kèm ý kiến phản đối, rồi đối chiếu như K04.
  async confirmWithObjection(tx: Tx, scope: AccessScope, id: string, ifMatch: string | undefined, note: string) {
    const row = await this.lockForWrite(scope, id, ifMatch, true);
    if (!this.awaitsManager(row)) throw problems.conflict('INVALID_TRANSITION', 'Biên bản không ở trạng thái chờ quản lý quyết định');
    this.assertComplete(row);
    if (row.photos.some((p) => !p.file.checksum)) throw problems.guardFailed('Có ảnh chưa được kiểm', [{ code: 'FILE_NOT_UPLOADED', target: 'inspection' }]);
    await tx.inspectionItem.update({ where: { inspection_id_item_code: { inspection_id: id, item_code: CUSTOMER_ITEM } }, data: { result: 'CONFIRMED_OBJECTION' } });
    await this.transition(tx, scope, row, { status: 'CONFIRMED', confirmed_at: this.clock.now() }, 'CONFIRM_WITH_OBJECTION', 'K07', { note });
    return this.compare(tx, scope, id);
  }

  // K03 của ROM: trả biên bản về cho nhân viên lập lại.
  async requestRevision(tx: Tx, scope: AccessScope, id: string, ifMatch: string | undefined, note: string): Promise<{ id: string; status: string; version: number }> {
    const row = await this.lockForWrite(scope, id, ifMatch, true);
    if (!this.awaitsManager(row)) throw problems.conflict('INVALID_TRANSITION', 'Biên bản không ở trạng thái chờ quản lý quyết định');
    await tx.inspectionItem.update({ where: { inspection_id_item_code: { inspection_id: id, item_code: CUSTOMER_ITEM } }, data: { result: 'OBJECTED' } });
    const view = await this.transition(tx, scope, row, { status: 'IN_PROGRESS', recorded_at: null }, 'REQUEST_REVISION', 'K03', { note });
    return { id, status: view.status, version: view.version };
  }

  private differences(pickup: Row, back: Row): Difference[] {
    const before = new Map(pickup.items.map((i) => [i.item_code, i.result]));
    return Object.entries(this.sections(back)).flatMap(([group, section]) =>
      section.items
        .filter((i) => i.condition !== (before.get(`${group}.${i.code}`) ?? 'OK'))
        .map((i) => ({ group, code: i.code, before: before.get(`${group}.${i.code}`) ?? 'OK', after: i.condition, note: i.note ?? null, photoFileIds: section.photoFileIds })));
  }

  private async pickupOf(rentalOrderId: string): Promise<Row> {
    const found = await this.db.client.inspection.findFirst({ where: { rental_order_id: rentalOrderId, inspection_type: 'PICKUP', status: { in: ['CONFIRMED', 'COMPARED'] } }, include: INCLUDE });
    if (!found) throw problems.guardFailed('Chưa có biên bản bàn giao đã xác nhận', [{ code: 'HANDOVER_INSPECTION_MISSING', target: 'inspection' }]);
    return found;
  }

  // K05: mỗi hư hỏng mới thành một sai lệch có ảnh bằng chứng và một sự cố (BR-S10).
  async compare(tx: Tx, scope: AccessScope, id: string) {
    const back = await this.find(id);
    const pickup = await this.pickupOf(back.rental_order_id);
    const differences = this.differences(pickup, back);
    const incidentIds: string[] = [];
    for (const d of differences.filter((x) => x.after === 'DAMAGED')) {
      const description = `Hư hỏng phát hiện khi nhận lại: ${d.group}.${d.code}${d.note ? `, ${d.note}` : ''}`;
      const incidentId = await this.incidents.record(tx, { type: 'DAMAGE', staffId: null, rentalOrderId: back.rental_order_id, vehicleId: back.vehicle_id, description });
      const photos = await tx.inspectionPhoto.findMany({ where: { inspection_id: id, item_code: d.group }, select: { id: true } });
      await tx.inspectionDiscrepancy.create({
        data: { baseline_inspection_id: pickup.id, detected_inspection_id: id, incident_id: incidentId, description, evidences: { create: photos.map((p) => ({ photo_id: p.id })) } },
      });
      incidentIds.push(incidentId);
    }
    const view = await this.transition(tx, scope, back, { status: 'COMPARED' }, 'COMPARE', 'K05');
    return { inspection: { id, status: view.status, version: view.version }, incidentIds, differences };
  }

  async diff(scope: AccessScope, id: string): Promise<DiffView> {
    const back = await this.visible(scope, id);
    if (back.inspection_type !== 'RETURN') throw problems.conflict('INVALID_TRANSITION', 'Chỉ biên bản nhận lại có đối chiếu');
    const pickup = await this.pickupOf(back.rental_order_id);
    return { inspectionId: id, pickupInspectionId: pickup.id, differences: this.differences(pickup, back), odoDelta: back.odometer - pickup.odometer };
  }

  // K06 khi đơn bị hủy: gọi trong giao dịch của lệnh đơn thuê. actorId null là Hệ thống.
  async voidForOrder(tx: Tx, rentalOrderId: string, reason: string, actorId?: null): Promise<void> {
    const open = await tx.inspection.findMany({ where: { rental_order_id: rentalOrderId, status: { in: VOIDABLE } } });
    for (const row of open) {
      const updated = await tx.inspection.update({ where: { id: row.id }, data: { status: 'VOIDED', void_reason: reason, version: { increment: 1 } } });
      await this.audit.record({ action: 'VOID', entityType: 'Inspection', entityId: row.id, entityVersion: updated.version, fromState: row.status, toState: 'VOIDED', branchId: row.branch_id, ...(actorId === null && { actorId }), payload: { transition: 'K06' } });
    }
  }
}
