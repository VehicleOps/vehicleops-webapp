import { Injectable } from '@nestjs/common';
import { type Deposit, Prisma, type RentalOrder } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { problems } from '../../platform/problem';
import type { CashPaymentDto, CashPaymentView, DepositDetailView, RefundView } from './finance.dto';
import { type CancelCause, pendingCashRefund, remainingDebt } from './pending-refund';
import { isRentalCharge, pendingRentalRefund, REFUND_PENDING, rentalFeeDue, rentalFeeOf } from './rental-fee';
import { ShiftsService } from './shifts.service';
import { OPEN_INCIDENT_STATES } from '../incident/incident.states';

@Injectable()
export class PaymentsService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService, private readonly shifts: ShiftsService) {}

  // D02 tại quầy: thu đủ đúng mức cọc, ghi vào két của ca.
  async collectDeposit(scope: AccessScope, dto: CashPaymentDto): Promise<CashPaymentView> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [dto.rentalOrderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: dto.rentalOrderId }, include: { deposit: true } });
      if (!order) throw problems.notFound('Không có đơn');
      if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      if (order.status !== 'CONFIRMED' || order.deposit?.status !== 'PENDING') throw problems.conflict('INVALID_TRANSITION', 'Đơn không ở trạng thái chờ thu cọc');
      await this.db.lock('deposit', [order.deposit.id]);
      if (dto.amount !== Number(order.deposit.required_amount)) throw problems.guardFailed('Số tiền không khớp mức cọc', [{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
      const { shiftId, cashFloatId } = await this.shifts.current(tx, scope.accountId, order.pickup_branch_id);
      // Có thể đã hết hạn trong lúc đợi khóa két, trước lượt quét hủy đơn.
      const now = this.clock.now();
      if (order.hold_expires_at && order.hold_expires_at <= now) throw problems.conflict('INVALID_TRANSITION', 'Đã hết hạn thu cọc');
      const payment = await tx.payment.create({
        data: {
          rental_order_id: order.id, deposit_id: order.deposit.id, cash_float_id: cashFloatId, collected_by_staff_id: scope.accountId,
          purpose: 'DEPOSIT', direction: 'IN', method: 'CASH', amount: dto.amount, status: 'SUCCESS', created_at: now,
        },
      });
      // held_amount do trigger của nhóm cộng từ payment.
      const deposit = await tx.deposit.update({ where: { id: order.deposit.id }, data: { status: 'HELD', version: { increment: 1 } } });
      // Đã cọc thì giữ chỗ trở thành vững (BR-S36).
      await tx.rentalOrder.update({ where: { id: order.id }, data: { hold_expires_at: null, version: { increment: 1 } } });
      await this.audit.record({ action: 'DEPOSIT_HELD', entityType: 'Deposit', entityId: deposit.id, entityVersion: deposit.version, fromState: 'PENDING', toState: 'HELD', branchId: order.pickup_branch_id, payload: { transition: 'D02', paymentId: payment.id } });
      return { paymentId: payment.id, method: 'CASH', purpose: 'DEPOSIT', amount: dto.amount, shiftId, depositStatus: deposit.status };
    });
  }

  // D-42: tiền thuê thu tại quầy trước khi giao xe; khoản phí và giao dịch thu ghi cùng lúc.
  async collectRental(scope: AccessScope, dto: CashPaymentDto): Promise<CashPaymentView> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [dto.rentalOrderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: dto.rentalOrderId }, include: { price_snapshot: true, order_charges: true, deposit: { select: { status: true } } } });
      if (!order) throw problems.notFound('Không có đơn');
      if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      if (rentalFeeDue(order) === 0) throw problems.conflict('INVALID_TRANSITION', 'Đơn không còn tiền thuê phải thu');
      if (dto.amount !== rentalFeeOf(order.price_snapshot!)) throw problems.guardFailed('Số tiền không khớp tiền thuê', [{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
      const charge = await tx.orderCharge.create({ data: { rental_order_id: order.id, charge_type: 'OTHER', amount: dto.amount, status: 'PAID', created_at: this.clock.now() } });
      return this.recordChargePayment(tx, scope, order, order.pickup_branch_id, charge.id, dto, order.deposit?.status ?? 'PENDING');
    });
  }

  // Trả một khoản phí đang chờ (gia hạn, trả trễ, đền bù) tại quầy thay vì trừ vào cọc.
  async collectCharge(scope: AccessScope, dto: CashPaymentDto): Promise<CashPaymentView> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [dto.rentalOrderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: dto.rentalOrderId }, include: { deposit: { select: { status: true } } } });
      if (!order) throw problems.notFound('Không có đơn');
      const branchId = order.actual_return_at ? order.return_branch_id : order.pickup_branch_id;
      if (!canAccessBranch(scope, branchId)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      const charge = await tx.orderCharge.findFirst({ where: { id: dto.orderChargeId!, rental_order_id: order.id } });
      if (!charge) throw problems.validation([{ field: 'orderChargeId', code: 'UNKNOWN' }]);
      if (charge.status !== 'PENDING') throw problems.conflict('INVALID_TRANSITION', 'Khoản phí không còn chờ thu');
      if (dto.amount !== Number(charge.amount)) throw problems.guardFailed('Số tiền không khớp khoản phí', [{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
      await tx.orderCharge.update({ where: { id: charge.id }, data: { status: 'PAID' } });
      return this.recordChargePayment(tx, scope, order, branchId, charge.id, dto, order.deposit?.status ?? 'PENDING');
    });
  }

  // D12: trả công nợ một phần hoặc toàn bộ. D14 và R13 do tác vụ định kỳ làm khi đủ điều kiện.
  async collectDebt(scope: AccessScope, dto: CashPaymentDto): Promise<CashPaymentView> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [dto.rentalOrderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: dto.rentalOrderId }, include: { deposit: { select: { id: true } } } });
      if (!order) throw problems.notFound('Không có đơn');
      if (!canAccessBranch(scope, order.return_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      if (order.deposit) await this.db.lock('deposit', [order.deposit.id]);
      const deposit = order.deposit && (await tx.deposit.findUniqueOrThrow({ where: { id: order.deposit.id }, include: { payments: true } }));
      const due = deposit?.status === 'DEBT' ? remainingDebt(deposit, deposit.payments) : 0;
      if (!deposit || due <= 0) throw problems.guardFailed('Đơn không có công nợ cần thu', [{ code: 'NO_OUTSTANDING_DEBT', target: 'rentalOrder' }]);
      if (dto.amount > due) throw problems.guardFailed('Số tiền vượt công nợ còn lại', [{ code: 'AMOUNT_OUT_OF_RANGE', target: 'amount' }]);
      const { shiftId, cashFloatId } = await this.shifts.current(tx, scope.accountId, order.return_branch_id);
      const payment = await tx.payment.create({
        data: {
          rental_order_id: order.id, deposit_id: deposit.id, cash_float_id: cashFloatId, collected_by_staff_id: scope.accountId,
          purpose: 'DEBT_PAYMENT', direction: 'IN', method: 'CASH', amount: dto.amount, status: 'SUCCESS', created_at: this.clock.now(),
        },
      });
      await tx.deposit.update({ where: { id: deposit.id }, data: { version: { increment: 1 } } });
      await tx.rentalOrder.update({ where: { id: order.id }, data: { version: { increment: 1 } } });
      await this.audit.record({ action: 'DEBT_PAYMENT', entityType: 'Deposit', entityId: deposit.id, branchId: order.return_branch_id, payload: { transition: 'D12', amount: dto.amount, remaining: due - dto.amount, paymentId: payment.id } });
      return { paymentId: payment.id, method: 'CASH', purpose: 'DEBT', amount: dto.amount, shiftId, depositStatus: deposit.status, debtAmount: due - dto.amount };
    });
  }

  // D-45: hoàn đủ tiền thuê khi hủy trước bàn giao. Gọi trong giao dịch của R05.
  // NVVH hủy khi khách đứng tại quầy thì chi ngay từ két của mình; ROM hủy từ xa thì để khoản chờ,
  // vì ghi chi vào két của người khác làm lệch Cash Float và mất người chịu trách nhiệm.
  async refundRental(tx: Tx, scope: AccessScope, order: RentalOrder, chargeId: string): Promise<void> {
    if (scope.activeRole !== 'NVVH') {
      await tx.orderCharge.update({ where: { id: chargeId }, data: { status: REFUND_PENDING } });
      await this.audit.record({ action: 'RENTAL_REFUND_PENDING', entityType: 'RentalOrder', entityId: order.id, branchId: order.pickup_branch_id, payload: { orderChargeId: chargeId } });
      return;
    }
    await this.payOutRental(tx, scope, order, chargeId);
  }

  private async payOutRental(tx: Tx, scope: AccessScope, order: RentalOrder, chargeId: string): Promise<{ paymentId: string; amount: number; shiftId: string }> {
    const paid = await tx.payment.findFirstOrThrow({ where: { order_charge_id: chargeId, direction: 'IN', status: 'SUCCESS' } });
    const { shiftId, cashFloatId } = await this.shifts.current(tx, scope.accountId, order.pickup_branch_id, Number(paid.amount));
    const refund = await tx.payment.create({
      data: {
        rental_order_id: order.id, order_charge_id: chargeId, reversal_of_payment_id: paid.id, cash_float_id: cashFloatId, collected_by_staff_id: scope.accountId,
        purpose: 'CHARGE_PAYMENT', direction: 'OUT', method: 'CASH', amount: paid.amount, status: 'SUCCESS', created_at: this.clock.now(),
      },
    });
    await tx.orderCharge.update({ where: { id: chargeId }, data: { status: 'REFUNDED' } });
    await this.audit.record({ action: 'RENTAL_REFUND', entityType: 'RentalOrder', entityId: order.id, branchId: order.pickup_branch_id, payload: { amount: Number(paid.amount), paymentId: refund.id } });
    return { paymentId: refund.id, amount: Number(paid.amount), shiftId };
  }

  // Chi khoản tiền thuê đang chờ hoàn khi khách tới quầy; số tiền phải bằng đúng khoản đã thu.
  async payRentalRefund(scope: AccessScope, dto: CashPaymentDto): Promise<CashPaymentView> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [dto.rentalOrderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: dto.rentalOrderId }, include: { order_charges: true, deposit: { select: { status: true } } } });
      if (!order) throw problems.notFound('Không có đơn');
      if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      const charge = order.order_charges.find((c) => isRentalCharge(c, order.actual_pickup_at) && c.status === REFUND_PENDING);
      if (!charge) throw problems.conflict('INVALID_TRANSITION', 'Đơn không có tiền thuê chờ hoàn');
      if (dto.amount !== Number(charge.amount)) throw problems.guardFailed('Số tiền không khớp tiền thuê chờ hoàn', [{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
      const { paymentId, amount, shiftId } = await this.payOutRental(tx, scope, order, charge.id);
      await tx.rentalOrder.update({ where: { id: order.id }, data: { version: { increment: 1 } } });
      return { paymentId, method: 'CASH', purpose: 'RENTAL_REFUND', amount, shiftId, depositStatus: order.deposit?.status ?? 'CANCELLED' };
    });
  }

  private async recordChargePayment(tx: Tx, scope: AccessScope, order: RentalOrder, branchId: string, chargeId: string, dto: CashPaymentDto, depositStatus: string): Promise<CashPaymentView> {
    const { shiftId, cashFloatId } = await this.shifts.current(tx, scope.accountId, branchId);
    const payment = await tx.payment.create({
      data: {
        rental_order_id: order.id, order_charge_id: chargeId, cash_float_id: cashFloatId, collected_by_staff_id: scope.accountId,
        purpose: 'CHARGE_PAYMENT', direction: 'IN', method: 'CASH', amount: dto.amount, status: 'SUCCESS', created_at: this.clock.now(),
      },
    });
    const updated = await tx.rentalOrder.update({ where: { id: order.id }, data: { version: { increment: 1 } } });
    await this.audit.record({ action: 'CHARGE_PAID', entityType: 'RentalOrder', entityId: order.id, entityVersion: updated.version, branchId, payload: { purpose: dto.purpose, orderChargeId: chargeId, amount: dto.amount, paymentId: payment.id } });
    return { paymentId: payment.id, method: 'CASH', purpose: dto.purpose, amount: dto.amount, shiftId, depositStatus };
  }

  // D03, D04: hủy đơn đã cọc. Phần gọi giữ khóa đơn và cọc. Không tạo dòng chi khi chưa đưa tiền (ERD-27):
  // khoản chờ hoàn tính từ cọc, NVVH ghi dòng chi khi trả tại quầy.
  async closeCancelled(tx: Tx, order: RentalOrder, deposit: Deposit, terms: { H: number; FORFEIT_RATE: number }, cause: CancelCause): Promise<void> {
    // Hoàn khoản thu không phải tiền mặt đi qua cổng thanh toán, chưa làm.
    if ((await this.depositMethod(tx, deposit.id)) !== 'CASH') {
      throw problems.guardFailed('Đơn đã đặt cọc, chưa hủy được tại đây', [{ code: 'DEPOSIT_HELD', target: 'deposit' }]);
    }
    const now = this.clock.now();
    const held = Number(deposit.held_amount);
    const late = cause === 'CUSTOMER_REQUEST' && order.pickup_at.getTime() - now.getTime() < terms.H * 3600_000;
    const forfeit = late ? Math.round((held * terms.FORFEIT_RATE) / 100) : 0;
    const status = forfeit > 0 ? 'FORFEITED' : 'REFUNDED';
    const updated = await tx.deposit.update({ where: { id: deposit.id }, data: { status, deducted_amount: forfeit, closed_at: now, version: { increment: 1 } } });
    await this.audit.record({ action: 'DEPOSIT_CLOSE', entityType: 'Deposit', entityId: deposit.id, entityVersion: updated.version, fromState: deposit.status, toState: status, branchId: order.pickup_branch_id, payload: { transition: forfeit > 0 ? 'D04' : 'D03', forfeit, refundDue: held - forfeit, cause } });
    if (held - forfeit > 0) await this.notifyRefundDue(tx, order, held - forfeit);
  }

  private async depositMethod(tx: Tx, depositId: string): Promise<string | undefined> {
    return (await tx.payment.findFirst({ where: { deposit_id: depositId, purpose: 'DEPOSIT', direction: 'IN', status: 'SUCCESS' }, select: { method: true } }))?.method;
  }

  private async notifyRefundDue(tx: Tx, order: RentalOrder, amount: number): Promise<void> {
    const branch = await tx.branch.findUniqueOrThrow({ where: { id: order.pickup_branch_id }, select: { name: true } });
    await tx.notification.create({
      data: {
        recipient_account_id: order.customer_id, notif_type: 'CASH_REFUND_DUE', channel: 'IN_APP', ref_type: 'RentalOrder', ref_id: order.id, sent_at: this.clock.now(),
        content: `Bạn được hoàn ${amount.toLocaleString('vi-VN')} đ tiền cọc, nhận tại quầy ${branch.name}.`,
      },
    });
  }

  // Chi tiền hoàn tại quầy. Không vượt khoản đang chờ: chỉ kiểm ở đây, trigger không kiểm.
  async payRefund(scope: AccessScope, dto: CashPaymentDto): Promise<CashPaymentView> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [dto.rentalOrderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: dto.rentalOrderId }, include: { deposit: { select: { id: true } } } });
      if (!order) throw problems.notFound('Không có đơn');
      // Đơn hủy hoàn tại chi nhánh nhận; đơn đã trả xe hoàn tại chi nhánh trả, nơi khách đang đứng.
      const branchId = order.actual_return_at ? order.return_branch_id : order.pickup_branch_id;
      if (!canAccessBranch(scope, branchId)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      if (!order.deposit) throw problems.conflict('INVALID_TRANSITION', 'Đơn không có khoản chờ hoàn');
      await this.db.lock('deposit', [order.deposit.id]);
      const deposit = await tx.deposit.findUniqueOrThrow({ where: { id: order.deposit.id } });
      const due = pendingCashRefund(deposit, await this.depositMethod(tx, deposit.id));
      if (due <= 0) throw problems.conflict('INVALID_TRANSITION', 'Đơn không có khoản chờ hoàn');
      if (dto.amount > due) throw problems.guardFailed('Số tiền vượt khoản đang chờ hoàn', [{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
      const { shiftId, cashFloatId } = await this.shifts.current(tx, scope.accountId, branchId, dto.amount);
      // Hoàn cọc là khoản chi riêng, không phải giao dịch hoàn tác (ERD-28).
      const payment = await tx.payment.create({
        data: {
          rental_order_id: order.id, deposit_id: deposit.id, cash_float_id: cashFloatId, collected_by_staff_id: scope.accountId,
          purpose: 'DEPOSIT_REFUND', direction: 'OUT', method: 'CASH', amount: dto.amount, status: 'SUCCESS', created_at: this.clock.now(),
        },
      });
      await this.audit.record({ action: 'DEPOSIT_REFUND_PAID', entityType: 'Deposit', entityId: deposit.id, branchId, payload: { amount: dto.amount, paymentId: payment.id } });
      return { paymentId: payment.id, method: 'CASH', purpose: 'DEPOSIT_REFUND', amount: dto.amount, shiftId, depositStatus: deposit.status };
    });
  }

  async deposit(scope: AccessScope, orderId: string): Promise<DepositDetailView> {
    const order = await this.db.client.rentalOrder.findUnique({ where: { id: orderId }, include: { deposit: { include: { payments: { orderBy: { created_at: 'asc' } } } }, price_snapshot: true, order_charges: { orderBy: { created_at: 'asc' } }, incidents: { where: { status: { in: [...OPEN_INCIDENT_STATES] } }, select: { id: true }, take: 1 } } });
    if (!order) throw problems.notFound('Không có đơn');
    const own = scope.audience === 'customer' ? order.customer_id === scope.customerId : canAccessBranch(scope, order.pickup_branch_id) || canAccessBranch(scope, order.return_branch_id);
    if (!own) throw problems.forbidden('Đơn ngoài phạm vi');
    const d = order.deposit;
    if (!d) throw problems.notFound('Đơn chưa có tiền cọc');
    return {
      id: d.id, rentalOrderId: orderId, status: d.status, amount: Number(d.required_amount), heldAmount: Number(d.held_amount), refundAmount: Number(d.refunded_amount),
      deductedAmount: Number(d.deducted_amount), holdbackAmount: Number(d.holdback_amount), debtAmount: remainingDebt(d, d.payments),
      holdbackUntil: d.holdback_until?.toISOString() ?? null,
      deductions: order.order_charges.map((c) => ({ id: c.id, kind: isRentalCharge(c, order.actual_pickup_at) ? 'RENTAL' : c.charge_type === 'OTHER' ? 'LATE_FEE' : c.charge_type, amount: Number(c.amount), status: c.status })),
      rentalFeeDue: rentalFeeDue(order),
      awaitingIncident: d.status === 'HOLDBACK' && order.incidents.length > 0,
      pendingCashRefund: pendingCashRefund(d, d.payments.find((p) => p.purpose === 'DEPOSIT' && p.direction === 'IN' && p.status === 'SUCCESS')?.method),
      pendingRentalRefund: pendingRentalRefund(order.order_charges, order.actual_pickup_at),
      payments: d.payments.map((p) => ({ id: p.id, purpose: p.purpose, direction: p.direction, method: p.method, amount: Number(p.amount), status: p.status, createdAt: p.created_at.toISOString() })),
    };
  }

  // Đã chi (từ payment) và đang chờ chi (tính từ cọc). Việc hôm nay, bàn giao ca dùng cùng truy vấn đang chờ.
  async refunds(scope: AccessScope, rentalOrderId?: string): Promise<{ items: RefundView[]; meta: { total: number } }> {
    const scoped = branchFilter(scope);
    const paid = await this.db.client.payment.findMany({
      where: { purpose: 'DEPOSIT_REFUND', ...(rentalOrderId && { rental_order_id: rentalOrderId }), ...(scoped && { rental_order: { OR: [{ pickup_branch_id: scoped }, { return_branch_id: scoped }] } }) },
      include: { rental_order: { select: { actual_return_at: true } }, collected_by: { select: { account: { select: { full_name: true } } } } },
      orderBy: { created_at: 'desc' },
      take: 200,
    });
    const items: RefundView[] = [
      ...(await this.pending(scope, rentalOrderId)),
      ...paid.map((p) => ({
        id: p.id, rentalOrderId: p.rental_order_id, amount: Number(p.amount), reason: p.rental_order.actual_return_at ? 'DEPOSIT_SETTLEMENT' : 'ORDER_CANCELLED', channel: p.method, status: 'SUCCEEDED',
        completedAt: p.created_at.toISOString(), completedByName: p.collected_by?.account.full_name ?? null,
      })),
    ];
    return { items, meta: { total: items.length } };
  }

  private async pending(scope: AccessScope, rentalOrderId?: string): Promise<RefundView[]> {
    const scoped = branchFilter(scope);
    const due = Prisma.sql`(d.held_amount - d.deducted_amount - d.refunded_amount - CASE WHEN d.status = 'HOLDBACK' THEN d.holdback_amount ELSE 0 END)`;
    const rows = await this.db.client.$queryRaw<{ id: string; orderId: string; amount: number; returned: boolean }[]>(Prisma.sql`
      SELECT d.id, ro.id AS "orderId", ${due}::float8 AS amount, ro.actual_return_at IS NOT NULL AS returned
        FROM deposit d JOIN rental_order ro ON ro.id = d.rental_order_id
       WHERE d.status IN ('REFUNDED', 'FORFEITED', 'CLEARED', 'HOLDBACK')
         AND ${due} > 0
         AND EXISTS (SELECT 1 FROM payment p WHERE p.deposit_id = d.id AND p.purpose = 'DEPOSIT' AND p.direction = 'IN' AND p.method = 'CASH' AND p.status = 'SUCCESS')
         ${rentalOrderId ? Prisma.sql`AND ro.id = ${rentalOrderId}::uuid` : Prisma.empty}
         ${scoped ? Prisma.sql`AND (CASE WHEN ro.actual_return_at IS NULL THEN ro.pickup_branch_id ELSE ro.return_branch_id END) = ANY(${scoped.in}::uuid[])` : Prisma.empty}
       ORDER BY d.closed_at, d.id`);
    return rows.map((r) => ({ id: r.id, rentalOrderId: r.orderId, amount: r.amount, reason: r.returned ? 'DEPOSIT_SETTLEMENT' : 'ORDER_CANCELLED', channel: 'CASH', status: 'PENDING', completedAt: null, completedByName: null }));
  }
}
