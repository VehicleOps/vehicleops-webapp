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
import { MaintenanceService } from '../maintenance/maintenance.service';
import { ParametersService } from '../policy/parameters.service';
import { CONDITIONS, type ConfirmReadinessDto, type ReadinessPreview, type ReadinessResult } from './readiness.dto';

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
  ) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    this.sweeper = setInterval(() => void this.suspendExpired().catch((e: Error) => this.logger.error(`Hạn giấy tờ: ${e.message}`)), DOCUMENT_SWEEP_MS);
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
    const flagged = await this.maintenance.openOrders(vehicle.id);
    // C6: giấy tờ còn hiệu lực đến hết lượt thuê kế tiếp đã giữ lịch, không có thì đến hôm nay.
    const next = await this.db.client.vehicleScheduleHold.findFirst({
      where: { vehicle_id: vehicle.id, is_active: true, rental_order: { status: 'CONFIRMED' } },
      include: { rental_order: { select: { return_at: true } } },
      orderBy: { start_at: 'asc' },
    });
    const until = vnDateOf(next?.rental_order?.return_at ?? this.clock.now());
    const [docs] = await this.db.client.$queryRaw<{ ok: boolean }[]>`SELECT fn_vehicle_docs_valid(${vehicle.id}::uuid, ${until}::date) AS ok`;
    return { C4: incidents.length === 0, C5: flagged.length === 0, C6: docs!.ok, openIncidentIds: incidents.map((i) => i.id), flaggedMaintenanceIds: flagged };
  }

  async preview(scope: AccessScope, id: string): Promise<ReadinessPreview> {
    const vehicle = await this.scoped(scope, id);
    const { openIncidentIds, flaggedMaintenanceIds, ...checks } = await this.facts(vehicle);
    return { vehicleId: id, status: vehicle.status, C2: null, ...checks, detail: { energyMin: await this.parameters.current('ENERGY_MIN'), openIncidentIds, flaggedMaintenanceIds } };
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
      const maintenanceOrderId = await this.maintenance.open(tx, { vehicleId: id, staffId: scope.accountId, branchId: vehicle.managing_branch_id, reason: reason.trim() });
      return { vehicle: moved, maintenanceOrderId };
    });
  }

  // V09, V10, V13. C2, C3 không đạt thì xe ở lại CLEANING và không ghi gì.
  async confirm(scope: AccessScope, id: string, ifMatch: string | undefined, dto: ConfirmReadinessDto): Promise<ReadinessResult> {
    return this.db.run(async (tx) => {
      const vehicle = await this.locked(scope, id, ifMatch);
      this.assertStatus(vehicle, 'readiness-checks', 'CLEANING');
      const facts = await this.facts(vehicle);
      const computed = { C2: dto.energyLevel >= (await this.parameters.current('ENERGY_MIN')), C4: facts.C4, C5: facts.C5, C6: facts.C6 };
      const wrong = (Object.keys(computed) as (keyof typeof computed)[]).filter((k) => dto.checks[k] !== computed[k]);
      if (wrong.length > 0) throw problems.guardFailed('Kết quả gửi lên không khớp dữ liệu', wrong.map((target) => ({ code: 'READINESS_CHECK_MISMATCH', target })));

      const checks = { C1: dto.checks.C1, C3: dto.checks.C3, ...computed };
      const failed = CONDITIONS.filter((c) => !checks[c]);
      const needsMaintenance = !checks.C1 || !checks.C4 || !checks.C5;
      if (failed.length > 0 && checks.C6 && !needsMaintenance) {
        throw problems.guardFailed('Điều kiện sẵn sàng chưa thỏa', failed.map((target) => ({ code: 'READINESS_CHECK_FAILED', target })));
      }
      const order = await tx.rentalOrder.findFirst({ where: { vehicle_id: id, actual_return_at: { not: null } }, orderBy: { actual_return_at: 'desc' }, select: { id: true } });
      const record = await tx.readinessCheck.create({
        data: {
          vehicle_id: id, rental_order_id: order?.id ?? null, confirmed_by_staff_id: scope.accountId, confirmed_at: this.clock.now(),
          c1_cleaning_safety: checks.C1, c2_energy: checks.C2, c3_accessories: checks.C3, c4_no_open_incident: checks.C4, c5_no_maintenance_flag: checks.C5, c6_legal_docs: checks.C6,
        },
      });
      const measured = { energyLevel: dto.energyLevel, readinessCheckId: record.id };
      const result = !checks.C6 ? 'FAILED_DOCUMENTS' : failed.length > 0 ? 'FAILED_MAINTENANCE' : 'PASSED';
      const [to, transition] = result === 'PASSED' ? ['AVAILABLE', 'V09'] : result === 'FAILED_DOCUMENTS' ? ['OUT_OF_SERVICE', 'V13'] : ['MAINTENANCE', 'V10'];
      const moved = await this.move(tx, vehicle, to, transition, measured);
      let maintenanceOrderId: string | undefined;
      if (result === 'FAILED_MAINTENANCE') {
        maintenanceOrderId = facts.flaggedMaintenanceIds[0]
          ?? (await this.maintenance.open(tx, { vehicleId: id, staffId: scope.accountId, branchId: vehicle.managing_branch_id, reason: `Kiểm tra sẵn sàng không đạt: ${failed.join(', ')}`, readinessCheckId: record.id }));
      }
      return { result, checks, failed, vehicle: { id, status: moved.status, etag: etagOf(moved.version) }, ...(maintenanceOrderId && { maintenanceOrderId }) };
    });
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
        await this.move(tx, vehicle, 'OUT_OF_SERVICE', 'V13', {}, null);
        const managers = await tx.roleAssignment.findMany({ where: { branch_id: vehicle.managing_branch_id, revoked_at: null, role: { name: 'BRANCH_MANAGER' } }, select: { staff_id: true } });
        await tx.notification.createMany({
          data: managers.map((m) => ({ recipient_account_id: m.staff_id, notif_type: 'VEHICLE_DOCUMENTS_EXPIRED', channel: 'IN_APP', ref_type: 'Vehicle', ref_id: id, sent_at: this.clock.now(), content: `Xe ${vehicle.plate_number} hết hạn giấy tờ, đã ngưng khai thác.` })),
        });
        suspended += 1;
      });
    }
    return suspended;
  }
}
