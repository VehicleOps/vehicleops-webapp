import { periodicDue } from '../maintenance/periodic';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Vehicle } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch, etagOf } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { vnDateOf } from '../../platform/vn-date';
import { vehicleRecovery } from '../fleet/vehicle-recovery';
import { IncidentService } from '../incident/incident.service';
import { OPEN_INCIDENT_STATES } from '../incident/incident.states';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { ParametersService } from '../policy/parameters.service';
import { CONDITIONS, type ConfirmReadinessDto, type OutOfServiceDto, type ReadinessPreview, type ReadinessResult } from './readiness.dto';

const DOCUMENT_SWEEP_MS = 3600_000;
// Vi phạm giao thông không ảnh hưởng việc khai thác xe.
const BLOCKING_INCIDENTS = ['RECORDED', 'VERIFIED', 'PROPOSAL'];

@Injectable()
export class ReadinessService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Readiness');
  private sweeper: NodeJS.Timeout | undefined;

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly parameters: ParametersService,
    private readonly maintenance: MaintenanceService,
    private readonly incidents: IncidentService,
  ) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    this.sweeper = setInterval(() => void this.suspendExpired().then(() => this.remindExpiring()).catch((e: Error) => this.logger.error(`Hạn giấy tờ: ${e.message}`)), DOCUMENT_SWEEP_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  private async scoped(scope: AccessScope, id: string): Promise<Vehicle> {
    const vehicle = await this.db.client.vehicle.findUnique({ where: { id } });
    if (!vehicle) throw problems.notFound('Không có phương tiện');
    if (!canAccessBranch(scope, vehicle.managing_branch_id)) throw problems.forbidden('Phương tiện thuộc chi nhánh khác');
    return vehicle;
  }

  private async locked(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<Vehicle> {
    await this.db.lock('vehicle', [id]);
    const vehicle = await this.scoped(scope, id);
    assertIfMatch(ifMatch, vehicle.version);
    return vehicle;
  }

  private assertStatus(vehicle: Vehicle, command: string, from: string): void {
    if (vehicle.status !== from) throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "${command}" từ ${vehicle.status}`);
  }

  private async move(tx: Tx, vehicle: Vehicle, to: string, transition: string, extra: Record<string, unknown> = {}, actorId?: null): Promise<Vehicle> {
    const updated = await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: to, version: { increment: 1 } } });
    await this.audit.record({ action: transition, entityType: 'Vehicle', entityId: vehicle.id, entityVersion: updated.version, fromState: vehicle.status, toState: to, branchId: vehicle.managing_branch_id, ...(actorId === null && { actorId }), payload: { transition, ...extra } });
    return updated;
  }

  // C4 đến C6 do máy chủ tính từ dữ liệu.
  private async facts(vehicle: Vehicle) {
    const incidents = await this.db.client.incident.findMany({
      where: { vehicle_id: vehicle.id, status: { in: BLOCKING_INCIDENTS }, incident_type: { not: 'TRAFFIC_VIOLATION' } },
      select: { id: true },
    });
    // Sự cố đã quyết định nhưng phương án chặn khai thác: chặn đến khi lệnh bảo dưỡng của sự cố hoàn tất.
    const unrepaired = await this.maintenance.unrepairedIncidents(vehicle.id);
    const blocking = [...incidents.map((i) => i.id), ...unrepaired];
    const maintenanceDue = (await periodicDue(this.db.client, { ids: [vehicle.id] })).length > 0;
    const flagged = await this.maintenance.openOrders(vehicle.id);
    // C6: giấy tờ còn hiệu lực đến hết lượt thuê kế tiếp đã giữ lịch, không có thì đến hôm nay.
    const next = await this.db.client.vehicleScheduleHold.findFirst({
      where: { vehicle_id: vehicle.id, is_active: true, rental_order: { status: 'CONFIRMED' } },
      include: { rental_order: { select: { return_at: true } } },
      orderBy: { start_at: 'asc' },
    });
    const until = vnDateOf(next?.rental_order?.return_at ?? this.clock.now());
    const [docs] = await this.db.client.$queryRaw<{ ok: boolean }[]>`SELECT fn_vehicle_docs_valid(${vehicle.id}::uuid, ${until}::date) AS ok`;
    return { C4: blocking.length === 0, maintenanceDue, C5: !maintenanceDue && flagged.length === 0, C6: docs!.ok, openIncidentIds: blocking, flaggedMaintenanceIds: flagged };
  }

  async preview(scope: AccessScope, id: string): Promise<ReadinessPreview> {
    const vehicle = await this.scoped(scope, id);
    const { openIncidentIds, flaggedMaintenanceIds, maintenanceDue, ...checks } = await this.facts(vehicle);
    return { vehicleId: id, status: vehicle.status, C2: null, ...checks, detail: { energyMin: await this.parameters.current('ENERGY_MIN'), openIncidentIds, flaggedMaintenanceIds, maintenanceDue } };
  }

  private async lockActiveRental(tx: Tx, scope: AccessScope, id: string, ifMatch: string | undefined) {
    const active = { vehicle_id: id, status: { in: ['IN_PROGRESS', 'OVERDUE'] } };
    const candidate = await tx.rentalOrder.findFirst({ where: active, select: { id: true } });
    if (candidate) await this.db.lock('rental_order', [candidate.id]);
    const vehicle = await this.locked(scope, id, ifMatch);
    const order = candidate && await tx.rentalOrder.findFirst({ where: { ...active, id: candidate.id }, select: { id: true } });
    return { order, vehicle };
  }

  async outOfService(scope: AccessScope, id: string, ifMatch: string | undefined, dto: OutOfServiceDto): Promise<Vehicle> {
    const reason = dto.reason.trim();
    if (reason.length < 5) throw problems.validation([{ code: 'INVALID_VALUE', field: 'reason' }]);
    return this.db.run(async (tx) => {
      const { order, vehicle } = await this.lockActiveRental(tx, scope, id, ifMatch);
      this.assertStatus(vehicle, 'out-of-service', 'IN_USE');
      if (!order) {
        throw problems.conflict('INVALID_TRANSITION', 'Xe không còn lượt thuê đang mở');
      }
      let incidentId = dto.incidentId;
      if (incidentId) {
        await this.db.lock('incident', [incidentId]);
        const linked = await tx.incident.count({
          where: { id: incidentId, branch_id: vehicle.managing_branch_id, vehicle_id: id,
            rental_order_id: order.id, status: { in: [...OPEN_INCIDENT_STATES] } },
        });
        if (!linked) throw problems.guardFailed('Sự cố không thuộc lượt thuê đang mở', [{ code: 'NOT_ELIGIBLE', target: 'incidentId' }]);
      } else {
        incidentId = await this.incidents.record(tx, {
          type: 'VEHICLE_LOST', staffId: scope.accountId, vehicleId: id, rentalOrderId: order.id, description: reason,
        });
      }
      return this.move(tx, vehicle, 'OUT_OF_SERVICE', 'V06', { incidentId, rentalOrderId: order.id, reason });
    });
  }

  async recover(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<Vehicle> {
    return this.db.run(async (tx) => {
      const { order, vehicle } = await this.lockActiveRental(tx, scope, id, ifMatch);
      this.assertStatus(vehicle, 'recover', 'OUT_OF_SERVICE');
      const suspension = order && await vehicleRecovery(tx, vehicle.id, order.id);
      if (!order || !suspension) {
        throw problems.guardFailed('Không có lần ngưng khai thác của đơn đang mở', [{ code: 'V06_REQUIRED', target: 'vehicle' }]);
      }
      if (suspension.recoveredAt) throw problems.conflict('INVALID_TRANSITION', 'Xe đã được xác nhận thu hồi');
      const updated = await tx.vehicle.update({ where: { id }, data: { version: { increment: 1 } } });
      await this.audit.record({
        action: 'RECOVER', entityType: 'Vehicle', entityId: vehicle.id, entityVersion: updated.version, branchId: vehicle.managing_branch_id,
        payload: { suspensionId: suspension.suspensionId, rentalOrderId: order.id, recoveredAt: this.clock.now().toISOString() },
      });
      return updated;
    });
  }

  // V07: chỉ sau khi đã đối chiếu biên bản nhận lại.
  async sendToCleaning(scope: AccessScope, id: string, ifMatch: string | undefined): Promise<Vehicle> {
    return this.db.run(async (tx) => {
      const vehicle = await this.locked(scope, id, ifMatch);
      this.assertStatus(vehicle, 'send-to-cleaning', 'RETURNED_INSPECTING');
      const latest = await tx.inspection.findFirst({ where: { vehicle_id: id, inspection_type: 'RETURN', status: { not: 'VOIDED' } }, orderBy: { started_at: 'desc' }, select: { status: true } });
      if (latest?.status !== 'COMPARED') throw problems.guardFailed('Biên bản nhận lại chưa được đối chiếu', [{ code: 'INSPECTION_NOT_COMPARED', target: 'inspection' }]);
      return this.move(tx, vehicle, 'CLEANING', 'V07');
    });
  }

  // V08: hư hỏng ảnh hưởng an toàn.
  async sendToMaintenance(scope: AccessScope, id: string, ifMatch: string | undefined, reason: string): Promise<{ vehicle: Vehicle; maintenanceOrderId: string }> {
    return this.db.run(async (tx) => {
      const vehicle = await this.locked(scope, id, ifMatch);
      this.assertStatus(vehicle, 'send-to-maintenance', 'RETURNED_INSPECTING');
      const moved = await this.move(tx, vehicle, 'MAINTENANCE', 'V08', { reason });
      const maintenanceOrderId = await this.maintenance.open(tx, { vehicleId: id, staffId: scope.accountId, branchId: vehicle.managing_branch_id, reason: reason.trim(), repair: true });
      return { vehicle: moved, maintenanceOrderId };
    });
  }

  // V09, V10, V13. C2, C3 không đạt thì xe ở lại CLEANING; thiếu phụ kiện (C3) thì báo quản lý chi nhánh (FR-02, TC-VEH-020).
  async confirm(scope: AccessScope, id: string, ifMatch: string | undefined, dto: ConfirmReadinessDto): Promise<ReadinessResult> {
    const outcome = await this.db.run(async (tx): Promise<ReadinessResult | { rejected: (typeof CONDITIONS)[number][]; vehicle: Vehicle }> => {
      const vehicle = await this.locked(scope, id, ifMatch);
      this.assertStatus(vehicle, 'readiness-checks', 'CLEANING');
      const facts = await this.facts(vehicle);
      const computed = { C2: dto.energyLevel >= (await this.parameters.current('ENERGY_MIN')), C4: facts.C4, C5: facts.C5, C6: facts.C6 };
      const wrong = (Object.keys(computed) as (keyof typeof computed)[]).filter((k) => dto.checks[k] !== computed[k]);
      if (wrong.length > 0) throw problems.guardFailed('Kết quả gửi lên không khớp dữ liệu', wrong.map((target) => ({ code: 'READINESS_CHECK_MISMATCH', target })));

      const checks = { C1: dto.checks.C1, C3: dto.checks.C3, ...computed };
      const failed = CONDITIONS.filter((c) => !checks[c]);
      const needsMaintenance = !checks.C1 || !checks.C4 || !checks.C5;
      if (failed.length > 0 && checks.C6 && !needsMaintenance) return { rejected: failed, vehicle };
      const order = await tx.rentalOrder.findFirst({ where: { vehicle_id: id, actual_return_at: { not: null } }, orderBy: { actual_return_at: 'desc' }, select: { id: true } });
      const record = await tx.readinessCheck.create({
        data: {
          vehicle_id: id, rental_order_id: order?.id ?? null, confirmed_by_staff_id: scope.accountId, confirmed_at: this.clock.now(),
          c1_cleaning_safety: checks.C1, c2_energy: checks.C2, c3_accessories: checks.C3, c4_no_open_incident: checks.C4, c5_no_maintenance_flag: checks.C5, c6_legal_docs: checks.C6,
        },
      });
      const measured = { energyLevel: dto.energyLevel, readinessCheckId: record.id };
      const result = !checks.C6 ? 'FAILED_DOCUMENTS' : failed.length > 0 ? 'FAILED_MAINTENANCE' : 'PASSED';
      let moved: Vehicle;
      let maintenanceOrderId: string | undefined;
      if (result === 'FAILED_DOCUMENTS') {
        moved = await this.suspendForDocuments(tx, vehicle, measured);
      } else if (result === 'PASSED') {
        moved = await this.move(tx, vehicle, 'AVAILABLE', 'V09', measured);
      } else {
        moved = await this.move(tx, vehicle, 'MAINTENANCE', 'V10', measured);
        maintenanceOrderId = (await this.maintenance.open(tx, { vehicleId: id, staffId: scope.accountId, branchId: vehicle.managing_branch_id, reason: `Kiểm tra sẵn sàng không đạt: ${failed.join(', ')}`, readinessCheckId: record.id }));
      }
      return { result, checks, failed, vehicle: { id, status: moved.status, etag: etagOf(moved.version) }, ...(maintenanceOrderId && { maintenanceOrderId }) };
    });
    if (!('rejected' in outcome)) return outcome;
    // Lệnh bị từ chối không đổi trạng thái xe, nhưng việc thiếu phụ kiện vẫn được ghi lưu vết và báo quản lý trong một giao dịch riêng.
    if (outcome.rejected.includes('C3')) await this.reportMissingAccessories(outcome.vehicle);
    throw problems.guardFailed('Điều kiện sẵn sàng chưa thỏa', outcome.rejected.map((target) => ({ code: 'READINESS_CHECK_FAILED', target })));
  }

  private async reportMissingAccessories(vehicle: Vehicle): Promise<void> {
    await this.db.run(async (tx) => {
      await this.audit.record({ action: 'READINESS_ACCESSORY_MISSING', entityType: 'Vehicle', entityId: vehicle.id, branchId: vehicle.managing_branch_id, payload: { condition: 'C3' } });
      const managers = await tx.roleAssignment.findMany({ where: { branch_id: vehicle.managing_branch_id, revoked_at: null, role: { name: 'BRANCH_MANAGER' } }, select: { staff_id: true } });
      await tx.notification.createMany({ data: managers.map((m) => ({
        recipient_account_id: m.staff_id, notif_type: 'VEHICLE_ACCESSORY_MISSING', channel: 'IN_APP' as const, ref_type: 'Vehicle', ref_id: vehicle.id, sent_at: this.clock.now(),
        content: `Xe ${vehicle.plate_number} thiếu phụ kiện khi kiểm tra sẵn sàng; xe giữ ở trạng thái vệ sinh.`,
      })) });
    });
  }

  private async suspendForDocuments(tx: Tx, vehicle: Vehicle, extra: Record<string, unknown> = {}): Promise<Vehicle> {
    const orders = await tx.rentalOrder.findMany({
      where: { vehicle_id: vehicle.id, status: 'CONFIRMED' }, select: { id: true }, orderBy: { id: 'asc' },
    });
    const moved = await this.move(tx, vehicle, 'OUT_OF_SERVICE', 'V13', { ...extra, vehicleSwapOrderIds: orders.map((o) => o.id) }, null);
    const managers = await tx.roleAssignment.findMany({ where: { branch_id: vehicle.managing_branch_id, revoked_at: null, role: { name: 'BRANCH_MANAGER' } }, select: { staff_id: true } });
    const notices = [
      { notif_type: 'VEHICLE_DOCUMENTS_EXPIRED', ref_type: 'Vehicle', ref_id: vehicle.id, content: `Xe ${vehicle.plate_number} ngưng khai thác vì giấy tờ không đủ hiệu lực.` },
      ...orders.map((o) => ({ notif_type: 'VEHICLE_SWAP_REQUIRED', ref_type: 'RentalOrder', ref_id: o.id, content: `Đơn cần đổi xe vì giấy tờ xe ${vehicle.plate_number} không đủ hiệu lực.` })),
    ];
    await tx.notification.createMany({ data: managers.flatMap((m) => notices.map((notice) => ({ ...notice, recipient_account_id: m.staff_id, channel: 'IN_APP', sent_at: this.clock.now() }))) });
    return moved;
  }

  // Gọi sau khi khóa xe; giấy tờ có thể đã được gia hạn kể từ lúc quét.
  async suspendIfExpired(tx: Tx, vehicle: Vehicle): Promise<boolean> {
    const [docs] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT fn_vehicle_docs_valid(${vehicle.id}::uuid) AS ok`;
    if (docs!.ok) return false;
    await this.suspendForDocuments(tx, vehicle);
    return true;
  }

  // BR-S07, FR-03: nhắc quản lý chi nhánh trước N ngày khi bản giấy tờ còn hiệu lực xa nhất của một loại sắp hết hạn.
  // Mỗi bản giấy tờ chỉ nhắc một lần; gia hạn (thêm bản mới) thì bản cũ không còn được xét.
  async remindExpiring(): Promise<number> {
    const days = await this.parameters.current('N');
    const due = await this.db.client.$queryRaw<{ id: string; vehicle_id: string; branch: string; plate: string; doc_type: string; valid_until: Date }[]>`
      SELECT d.id::text, d.vehicle_id::text, v.managing_branch_id::text AS branch, v.plate_number AS plate, d.doc_type, d.valid_until
        FROM (SELECT DISTINCT ON (vehicle_id, doc_type) * FROM vehicle_document
               WHERE valid_until IS NOT NULL AND (issued_at IS NULL OR issued_at <= current_date)
               ORDER BY vehicle_id, doc_type, valid_until DESC) d
        JOIN vehicle v ON v.id = d.vehicle_id
       WHERE v.status <> 'RETIRED'
         AND d.valid_until BETWEEN current_date AND current_date + ${days}::int
         AND NOT EXISTS (SELECT 1 FROM notification n WHERE n.notif_type = 'VEHICLE_DOCUMENT_EXPIRING' AND n.ref_id = d.id::text)`;
    const label: Record<string, string> = { REGISTRATION: 'đăng ký xe', TECHNICAL_INSPECTION: 'đăng kiểm', LIABILITY_INSURANCE: 'bảo hiểm TNDS' };
    for (const doc of due) {
      const managers = await this.db.client.roleAssignment.findMany({ where: { branch_id: doc.branch, revoked_at: null, role: { name: 'BRANCH_MANAGER' } }, select: { staff_id: true } });
      await this.db.client.notification.createMany({ data: managers.map((m) => ({
        recipient_account_id: m.staff_id, notif_type: 'VEHICLE_DOCUMENT_EXPIRING', channel: 'IN_APP' as const, ref_type: 'VehicleDocument', ref_id: doc.id, sent_at: this.clock.now(),
        content: `Giấy tờ ${label[doc.doc_type] ?? doc.doc_type} của xe ${doc.plate} hết hạn ngày ${vnDateOf(doc.valid_until).split('-').reverse().join('/')}; cần gia hạn để xe không bị ngưng khai thác.`,
      })) });
    }
    return due.length;
  }

  // V13 theo hạn giấy tờ; báo quản lý chi nhánh.
  async suspendExpired(): Promise<number> {
    const expired = await this.db.client.$queryRaw<{ id: string }[]>`
      SELECT id FROM vehicle WHERE status IN ('AVAILABLE', 'RESERVED', 'CLEANING') AND NOT fn_vehicle_docs_valid(id)`;
    let suspended = 0;
    for (const { id } of expired) {
      await this.db.run(async (tx) => {
        await this.db.lock('vehicle', [id]);
        const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id } });
        if (!['AVAILABLE', 'RESERVED', 'CLEANING'].includes(vehicle.status)) return;
        if (!(await this.suspendIfExpired(tx, vehicle))) return;
        suspended += 1;
      });
    }
    return suspended;
  }
}
