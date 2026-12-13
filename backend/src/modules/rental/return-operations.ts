import type { RentalOrder } from '@prisma/client';
import type { AuditService } from '../../platform/audit';
import type { Tx } from '../../platform/database';
import type { SettlementService, SettledDeposit, SettlementTerms } from '../finance/settlement.service';
import { lateCharge } from './pricing';

interface ReturnPolicy extends SettlementTerms {
  G: number;
  M: number;
  BUFFER_MINUTES: number;
}

export async function policyOf(tx: Tx, orderId: string) {
  const snapshot = await tx.priceSnapshot.findUniqueOrThrow({ where: { rental_order_id: orderId } });
  return { policy: snapshot.policy_values as unknown as ReturnPolicy, rates: { dailyRate: Number(snapshot.daily_rate), hourlyRate: Number(snapshot.hourly_rate) } };
}

export async function closeOperations(tx: Tx, order: RentalOrder, audit: AuditService, settlement: SettlementService, hasOpen: boolean): Promise<{ order: RentalOrder; deposit: SettledDeposit }> {
  const closed = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: 'OPERATIONALLY_CLOSED', version: { increment: 1 } } });
  await audit.record({ action: 'CLOSE_OPERATIONS', entityType: 'RentalOrder', entityId: order.id, entityVersion: closed.version, fromState: order.status, toState: closed.status, branchId: order.return_branch_id, actorId: null, payload: { transition: 'R12' } });
  const { policy } = await policyOf(tx, order.id);
  return { order: closed, deposit: await settlement.settle(tx, closed, policy, hasOpen) };
}


// D-49. Tiền thuê và phí trễ dừng ở lúc ghi nhận mất xe, không phụ thuộc ROM chốt nhanh hay chậm.
// Đơn, cọc, xe và sự cố đã khóa tại I04. Không có V05 hay biên bản nhận lại.
export async function closeLostRental(tx: Tx, order: RentalOrder, incidentId: string, lostAt: Date, audit: AuditService, settlement: SettlementService, hasOpen: boolean) {
  const { policy, rates } = await policyOf(tx, order.id);
  const late = lateCharge(order.return_at, lostAt, policy.G, rates, policy.M);
  const returned = await tx.rentalOrder.update({ where: { id: order.id }, data: { status: 'RETURNED', actual_return_at: lostAt, version: { increment: 1 } } });
  await tx.vehicleScheduleHold.updateMany({ where: { rental_order_id: order.id, is_active: true }, data: { is_active: false } });
  if (late.amount > 0) await settlement.addCharge(tx, order.id, late.amount);
  await audit.record({
    action: 'RETURN', entityType: 'RentalOrder', entityId: order.id, entityVersion: returned.version,
    fromState: order.status, toState: returned.status, branchId: order.return_branch_id,
    payload: { transition: order.status === 'OVERDUE' ? 'R11' : 'R10', lateHours: late.lateHours, lateFee: late.amount,
      unrecoverable: true, vehicleId: order.vehicle_id, incidentId },
  });
  await closeOperations(tx, returned, audit, settlement, hasOpen);
}
