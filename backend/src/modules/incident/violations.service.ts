import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { problems } from '../../platform/problem';
import type { ConfirmViolationDto, ConfirmedViolationView, ReconcileViolationDto, ReconciliationView } from './field.dto';
import { IncidentService } from './incident.service';

interface Pending {
  reconciliationId: string;
  orderId: string | null;
  plate: string;
  violatedAt: string;
  location: string;
  violationCode: string;
  dueAt: string;
  amount: number | null;
}

// UC-21. Bảng vi phạm chỉ có khi đã thành sự cố, nên lần đối soát nằm ở lưu vết của phương tiện.
@Injectable()
export class ViolationsService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService, private readonly incidents: IncidentService) {}

  async reconcile(scope: AccessScope, dto: ReconcileViolationDto): Promise<ReconciliationView> {
    const at = new Date(dto.violatedAt);
    const due = new Date(dto.dueAt);
    const plate = dto.plate.trim().toUpperCase();
    const location = dto.location.trim();
    const violationCode = dto.violationCode.trim();
    if (at > this.clock.now()) throw problems.validation([{ field: 'violatedAt', code: 'INVALID_VALUE' }]);
    if (due <= at) throw problems.validation([{ field: 'dueAt', code: 'INVALID_VALUE' }]);
    if (!location || !violationCode) throw problems.validation([{ field: location ? 'violationCode' : 'location', code: 'REQUIRED' }]);
    const amount = dto.amount ?? null;
    const none = { id: null, amount, rentalOrderId: null, customer: null, draftNotice: null };

    return this.db.run(async (tx) => {
      const vehicle = await tx.vehicle.findUnique({ where: { plate_number: plate } });
      if (!vehicle) return { ...none, result: 'PLATE_NOT_FOUND' };
      // Đơn có khoảng từ bàn giao đến nhận lại chứa thời điểm vi phạm (BR-S13).
      const order = await tx.rentalOrder.findFirst({
        where: { vehicle_id: vehicle.id, actual_pickup_at: { lte: at }, OR: [{ actual_return_at: null }, { actual_return_at: { gte: at } }] },
        include: { customer: { include: { account: { select: { full_name: true } } } } }, orderBy: { actual_pickup_at: 'desc' },
      });
      const branches = order ? [vehicle.managing_branch_id, order.pickup_branch_id, order.return_branch_id] : [vehicle.managing_branch_id];
      if (!branches.some((b) => canAccessBranch(scope, b))) throw problems.forbidden('Phương tiện ngoài phạm vi');

      const reconciliationId = randomUUID();
      const payload: Pending = { reconciliationId, orderId: order?.id ?? null, plate, violatedAt: at.toISOString(), location, violationCode, dueAt: due.toISOString(), amount };
      await this.audit.record({ action: 'RECONCILE_VIOLATION', entityType: 'Vehicle', entityId: vehicle.id, branchId: vehicle.managing_branch_id, payload: payload as unknown as Record<string, unknown> });
      if (!order) return { ...none, id: reconciliationId, result: 'OUTSIDE_RENTAL' };
      return {
        id: reconciliationId, result: 'MATCHED', amount, rentalOrderId: order.id, customer: { id: order.customer_id, fullName: order.customer.account.full_name },
        draftNotice: `Phương tiện thuê của bạn bị ghi nhận vi phạm giao thông tại ${location}. Cơ sở sẽ xử lý và thông báo kết quả.`,
      };
    });
  }

  // Tạo sự cố vi phạm (I01); tiếp tục xác minh và quyết định như mọi sự cố (D-36).
  async confirm(scope: AccessScope, id: string, dto: ConfirmViolationDto): Promise<ConfirmedViolationView> {
    return this.db.run(async (tx) => {
      const [event] = await tx.$queryRaw<{ vehicle: string; payload: Pending }[]>`
        SELECT entity_id AS vehicle, payload FROM audit_event WHERE entity_type = 'Vehicle' AND action = 'RECONCILE_VIOLATION' AND payload->>'reconciliationId' = ${id} LIMIT 1`;
      if (!event) throw problems.notFound('Không có lần đối soát');
      const data = event.payload;
      if (!data.orderId) throw problems.guardFailed('Vi phạm ngoài thời gian thuê', [{ code: 'OUTSIDE_RENTAL', target: 'violation' }]);
      await this.db.lock('rental_order', [data.orderId]);
      await this.db.lock('vehicle', [event.vehicle]);
      const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id: data.orderId } });
      const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: event.vehicle } });
      if (![vehicle.managing_branch_id, order.pickup_branch_id, order.return_branch_id].some((b) => canAccessBranch(scope, b))) throw problems.forbidden('Phương tiện ngoài phạm vi');
      const amount = dto.amount ?? data.amount;
      if (!amount) throw problems.validation([{ field: 'amount', code: 'REQUIRED' }]);
      const violatedAt = new Date(data.violatedAt);
      const same = await tx.trafficViolation.count({ where: { license_plate: data.plate, violation_at: violatedAt, violation_code: data.violationCode } });
      if (same) throw problems.conflict('INVALID_TRANSITION', 'Vi phạm này đã được ghi nhận');

      const incidentId = await this.incidents.record(tx, {
        type: 'TRAFFIC_VIOLATION', staffId: null, vehicleId: vehicle.id, rentalOrderId: order.id,
        description: `Vi phạm giao thông ${data.violationCode} tại ${data.location}`,
      });
      await tx.incident.update({ where: { id: incidentId }, data: { occurred_at: violatedAt } });
      await tx.trafficViolation.create({ data: {
        incident_id: incidentId, license_plate: data.plate, violation_at: violatedAt, location: data.location, violation_code: data.violationCode,
        fine_amount: amount, due_at: new Date(data.dueAt), source_ref: id,
      } });
      await tx.notification.create({ data: {
        recipient_account_id: order.customer_id, notif_type: 'TRAFFIC_VIOLATION', channel: 'IN_APP', ref_type: 'Incident', ref_id: incidentId, sent_at: this.clock.now(),
        content: dto.notice?.trim() || `Phương tiện thuê của bạn bị ghi nhận vi phạm giao thông, mức phạt ${amount.toLocaleString('vi-VN')} đ. Cơ sở sẽ xử lý và thông báo kết quả.`,
      } });
      return { id, status: 'CONFIRMED', incidentId, suggestedDeductionAmount: amount };
    });
  }
}
