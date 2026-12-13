import { Injectable } from '@nestjs/common';
import { type AccessScope } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { etagOf } from '../../platform/occ';
import { problems, type ProblemDetail } from '../../platform/problem';
import { rentalFeeDue } from '../finance/rental-fee';
import { reservedForOrder } from '../fleet/vehicle-reservation';
import { InspectionService } from '../inspection/inspection.service';
import type { HandoverResult } from './handover.dto';
import { ReturnService } from './return.service';
import { PASSED_VERIFICATION } from './renter.service';

const ref = (row: { id: string; status: string; version: number }) => ({ id: row.id, status: row.status, etag: etagOf(row.version) });

@Injectable()
export class HandoverService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService, private readonly inspections: InspectionService, private readonly returns: ReturnService) {}

  // K04 kéo theo V04, R07 (bàn giao) hoặc K05, R12, quyết toán cọc (nhận lại) trong cùng giao dịch.
  async confirm(scope: AccessScope, inspectionId: string, ifMatch: string | undefined, signatureFileId: string): Promise<HandoverResult> {
    return this.db.run(async (tx) => {
      const found = await tx.inspection.findUnique({ where: { id: inspectionId }, select: { rental_order_id: true, vehicle_id: true } });
      if (!found) throw problems.notFound('Không có biên bản');
      await this.db.lock('rental_order', [found.rental_order_id]);
      const deposit = await tx.deposit.findUnique({ where: { rental_order_id: found.rental_order_id }, select: { id: true } });
      if (deposit) await this.db.lock('deposit', [deposit.id]);
      await this.db.lock('vehicle', [found.vehicle_id]);
      const inspection = await this.inspections.confirm(tx, scope, inspectionId, ifMatch, signatureFileId);
      if (inspection.type === 'RETURN') {
        const returned = await tx.rentalOrder.findUniqueOrThrow({ where: { id: found.rental_order_id } });
        if (returned.status !== 'RETURNED') throw problems.guardFailed('Đơn chưa nhận lại xe', [{ code: 'ORDER_NOT_RETURNED', target: 'rentalOrder' }]);
        const compared = await this.inspections.compare(tx, scope, inspectionId);
        const closed = await this.returns.close(tx, returned);
        return { inspection: ref(compared.inspection), rentalOrder: ref(closed.order), deposit: closed.deposit, incidentIds: compared.incidentIds, differences: compared.differences };
      }

      const order = await tx.rentalOrder.findUniqueOrThrow({
        where: { id: found.rental_order_id },
        include: { vehicle: true, deposit: true, contract: { select: { confirmed_at: true } }, price_snapshot: true, order_charges: true, renter_verifications: { where: { result: PASSED_VERIFICATION }, take: 1 } },
      });
      const vehicle = order.vehicle!;
      const errors: ProblemDetail[] = [];
      if (order.deposit?.status !== 'HELD') errors.push({ code: 'DEPOSIT_NOT_HELD', target: 'deposit' });
      if (rentalFeeDue(order) > 0) errors.push({ code: 'RENTAL_FEE_NOT_PAID', target: 'rentalOrder' });
      if (!order.contract?.confirmed_at) errors.push({ code: 'CONTRACT_NOT_ACCEPTED', target: 'rentalOrder' });
      if (order.renter_verifications.length === 0) errors.push({ code: 'RENTER_DOCUMENTS_INVALID', target: 'rentalOrder' });
      if (errors.length > 0) throw problems.guardFailed('Chưa đủ điều kiện giao xe', errors);
      if (order.status !== 'CONFIRMED' || vehicle.id !== found.vehicle_id || vehicle.status !== 'RESERVED'
        || !(await reservedForOrder(tx, vehicle.id, order.id))) {
        throw problems.conflict('INVALID_TRANSITION', 'Đơn hoặc xe không còn chờ giao');
      }

      const now = this.clock.now();
      const car = await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: 'IN_USE', version: { increment: 1 } } });
      const rental = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: 'IN_PROGRESS', actual_pickup_at: now, hold_expires_at: null, version: { increment: 1 } } });
      await this.audit.record({ action: 'HANDOVER', entityType: 'Vehicle', entityId: car.id, entityVersion: car.version, fromState: vehicle.status, toState: car.status, branchId: order.pickup_branch_id, payload: { transition: 'V04', rentalOrderId: order.id } });
      await this.audit.record({ action: 'HANDOVER', entityType: 'RentalOrder', entityId: order.id, entityVersion: rental.version, fromState: order.status, toState: rental.status, branchId: order.pickup_branch_id, payload: { transition: 'R07' } });
      return { inspection: ref(inspection), vehicle: ref(car), rentalOrder: ref(rental) };
    });
  }
}
