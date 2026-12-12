import { Injectable } from '@nestjs/common';
import { type AccessScope } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { etagOf } from '../../platform/occ';
import { problems, type ProblemDetail } from '../../platform/problem';
import { InspectionService } from '../inspection/inspection.service';
import type { HandoverResult } from './handover.dto';
import { PASSED_VERIFICATION } from './renter.service';

const ref = (row: { id: string; status: string; version: number }) => ({ id: row.id, status: row.status, etag: etagOf(row.version) });

@Injectable()
export class HandoverService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService, private readonly inspections: InspectionService) {}

  // K04 bàn giao kéo theo V04 và R07 trong cùng giao dịch: khách ký thì xe và đơn chuyển trạng thái cùng lúc.
  async confirm(scope: AccessScope, inspectionId: string, ifMatch: string | undefined, signatureFileId: string): Promise<HandoverResult> {
    return this.db.run(async (tx) => {
      const found = await tx.inspection.findUnique({ where: { id: inspectionId }, select: { rental_order_id: true, vehicle_id: true } });
      if (!found) throw problems.notFound('Không có biên bản');
      await this.db.lock('rental_order', [found.rental_order_id]);
      const deposit = await tx.deposit.findUnique({ where: { rental_order_id: found.rental_order_id }, select: { id: true } });
      if (deposit) await this.db.lock('deposit', [deposit.id]);
      await this.db.lock('vehicle', [found.vehicle_id]);
      const inspection = await this.inspections.confirmPickup(tx, scope, inspectionId, ifMatch, signatureFileId);

      const order = await tx.rentalOrder.findUniqueOrThrow({
        where: { id: found.rental_order_id },
        include: { vehicle: true, deposit: true, contract: { select: { confirmed_at: true } }, renter_verifications: { where: { result: PASSED_VERIFICATION }, take: 1 } },
      });
      const vehicle = order.vehicle!;
      const errors: ProblemDetail[] = [];
      if (order.deposit?.status !== 'HELD') errors.push({ code: 'DEPOSIT_NOT_HELD', target: 'deposit' });
      if (!order.contract?.confirmed_at) errors.push({ code: 'CONTRACT_NOT_ACCEPTED', target: 'rentalOrder' });
      if (order.renter_verifications.length === 0) errors.push({ code: 'RENTER_DOCUMENTS_INVALID', target: 'rentalOrder' });
      if (errors.length > 0) throw problems.guardFailed('Chưa đủ điều kiện giao xe', errors);
      if (order.status !== 'CONFIRMED' || vehicle.status !== 'RESERVED') throw problems.conflict('INVALID_TRANSITION', 'Đơn hoặc xe không còn chờ giao');

      const now = this.clock.now();
      const car = await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: 'IN_USE', version: { increment: 1 } } });
      const rental = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: 'IN_PROGRESS', actual_pickup_at: now, hold_expires_at: null, version: { increment: 1 } } });
      await this.audit.record({ action: 'HANDOVER', entityType: 'Vehicle', entityId: car.id, entityVersion: car.version, fromState: vehicle.status, toState: car.status, branchId: order.pickup_branch_id, payload: { transition: 'V04', rentalOrderId: order.id } });
      await this.audit.record({ action: 'HANDOVER', entityType: 'RentalOrder', entityId: order.id, entityVersion: rental.version, fromState: order.status, toState: rental.status, branchId: order.pickup_branch_id, payload: { transition: 'R07' } });
      return { inspection: ref(inspection), vehicle: ref(car), rentalOrder: ref(rental) };
    });
  }
}
