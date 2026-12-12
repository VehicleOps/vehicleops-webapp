import { Injectable } from '@nestjs/common';
import { type Deposit, Prisma, type RentalOrder } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { problems } from '../../platform/problem';
import type { CashPaymentDto, CashPaymentView, DepositDetailView, RefundView } from './finance.dto';
import { type CancelCause, pendingCashRefund } from './pending-refund';
import { ShiftsService } from './shifts.service';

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
      const payment = await tx.payment.create({
        data: {
          rental_order_id: order.id, deposit_id: order.deposit.id, cash_float_id: cashFloatId, collected_by_staff_id: scope.accountId,
          purpose: 'DEPOSIT', direction: 'IN', method: 'CASH', amount: dto.amount, status: 'SUCCESS', created_at: this.clock.now(),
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
        content: `Đơn đã hủy. Bạn được hoàn ${amount.toLocaleString('vi-VN')} đ, nhận tại quầy ${branch.name}.`,
      },
    });
  }

  // Chi tiền hoàn tại quầy. Không vượt khoản đang chờ: chỉ kiểm ở đây, trigger không kiểm.
  async payRefund(scope: AccessScope, dto: CashPaymentDto): Promise<CashPaymentView> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [dto.rentalOrderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: dto.rentalOrderId }, include: { deposit: { select: { id: true } } } });
      if (!order) throw problems.notFound('Không có đơn');
      if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      if (!order.deposit) throw problems.conflict('INVALID_TRANSITION', 'Đơn không có khoản chờ hoàn');
      await this.db.lock('deposit', [order.deposit.id]);
      const deposit = await tx.deposit.findUniqueOrThrow({ where: { id: order.deposit.id } });
      const due = pendingCashRefund(deposit, await this.depositMethod(tx, deposit.id));
      if (due <= 0) throw problems.conflict('INVALID_TRANSITION', 'Đơn không có khoản chờ hoàn');
      if (dto.amount > due) throw problems.guardFailed('Số tiền vượt khoản đang chờ hoàn', [{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
      const { shiftId, cashFloatId } = await this.shifts.current(tx, scope.accountId, order.pickup_branch_id);
      // Hoàn cọc là khoản chi riêng, không phải giao dịch hoàn tác (ERD-28).
      const payment = await tx.payment.create({
        data: {
          rental_order_id: order.id, deposit_id: deposit.id, cash_float_id: cashFloatId, collected_by_staff_id: scope.accountId,
          purpose: 'DEPOSIT_REFUND', direction: 'OUT', method: 'CASH', amount: dto.amount, status: 'SUCCESS', created_at: this.clock.now(),
        },
      });
      await this.audit.record({ action: 'DEPOSIT_REFUND_PAID', entityType: 'Deposit', entityId: deposit.id, branchId: order.pickup_branch_id, payload: { amount: dto.amount, paymentId: payment.id } });
      return { paymentId: payment.id, method: 'CASH', purpose: 'DEPOSIT_REFUND', amount: dto.amount, shiftId, depositStatus: deposit.status };
    });
  }

  async deposit(scope: AccessScope, orderId: string): Promise<DepositDetailView> {
    const order = await this.db.client.rentalOrder.findUnique({ where: { id: orderId }, include: { deposit: { include: { payments: { orderBy: { created_at: 'asc' } } } } } });
    if (!order) throw problems.notFound('Không có đơn');
    const own = scope.audience === 'customer' ? order.customer_id === scope.customerId : canAccessBranch(scope, order.pickup_branch_id) || canAccessBranch(scope, order.return_branch_id);
    if (!own) throw problems.forbidden('Đơn ngoài phạm vi');
    const d = order.deposit;
    if (!d) throw problems.notFound('Đơn chưa có tiền cọc');
    return {
      id: d.id, rentalOrderId: orderId, status: d.status, amount: Number(d.required_amount), heldAmount: Number(d.held_amount), refundAmount: Number(d.refunded_amount),
      deductedAmount: Number(d.deducted_amount), holdbackAmount: Number(d.holdback_amount), debtAmount: Number(d.debt_amount),
      pendingCashRefund: pendingCashRefund(d, d.payments.find((p) => p.purpose === 'DEPOSIT' && p.direction === 'IN' && p.status === 'SUCCESS')?.method),
      payments: d.payments.map((p) => ({ id: p.id, purpose: p.purpose, direction: p.direction, method: p.method, amount: Number(p.amount), status: p.status, createdAt: p.created_at.toISOString() })),
    };
  }

  // Đã chi (từ payment) và đang chờ chi (tính từ cọc). Việc hôm nay, bàn giao ca dùng cùng truy vấn đang chờ.
  async refunds(scope: AccessScope, rentalOrderId?: string): Promise<{ items: RefundView[]; meta: { total: number } }> {
    const scoped = branchFilter(scope);
    const paid = await this.db.client.payment.findMany({
      where: { purpose: 'DEPOSIT_REFUND', ...(rentalOrderId && { rental_order_id: rentalOrderId }), ...(scoped && { rental_order: { pickup_branch_id: scoped } }) },
      include: { collected_by: { select: { account: { select: { full_name: true } } } } },
      orderBy: { created_at: 'desc' },
      take: 200,
    });
    const items: RefundView[] = [
      ...(await this.pending(scope, rentalOrderId)),
      ...paid.map((p) => ({
        id: p.id, rentalOrderId: p.rental_order_id, amount: Number(p.amount), reason: 'ORDER_CANCELLED', channel: p.method, status: 'SUCCEEDED',
        completedAt: p.created_at.toISOString(), completedByName: p.collected_by?.account.full_name ?? null,
      })),
    ];
    return { items, meta: { total: items.length } };
  }

  private async pending(scope: AccessScope, rentalOrderId?: string): Promise<RefundView[]> {
    const scoped = branchFilter(scope);
    const rows = await this.db.client.$queryRaw<{ id: string; orderId: string; amount: number }[]>(Prisma.sql`
      SELECT d.id, ro.id AS "orderId", (d.held_amount - d.deducted_amount - d.refunded_amount)::float8 AS amount
        FROM deposit d JOIN rental_order ro ON ro.id = d.rental_order_id
       WHERE d.status IN ('REFUNDED', 'FORFEITED', 'CLEARED')
         AND d.held_amount - d.deducted_amount - d.refunded_amount > 0
         AND EXISTS (SELECT 1 FROM payment p WHERE p.deposit_id = d.id AND p.purpose = 'DEPOSIT' AND p.direction = 'IN' AND p.method = 'CASH' AND p.status = 'SUCCESS')
         ${rentalOrderId ? Prisma.sql`AND ro.id = ${rentalOrderId}::uuid` : Prisma.empty}
         ${scoped ? Prisma.sql`AND ro.pickup_branch_id = ANY(${scoped.in}::uuid[])` : Prisma.empty}
       ORDER BY d.closed_at, d.id`);
    return rows.map((r) => ({ id: r.id, rentalOrderId: r.orderId, amount: r.amount, reason: 'ORDER_CANCELLED', channel: 'CASH', status: 'PENDING', completedAt: null, completedByName: null }));
  }
}
