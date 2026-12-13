import { Injectable } from '@nestjs/common';
import type { RentalOrder } from '@prisma/client';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { problems } from '../../platform/problem';
import { remainingDebt } from './pending-refund';

const DAY_MS = 86400_000;

export interface SettlementTerms {
  HOLDBACK_RATE: number;
  HOLDBACK_DAYS: number;
}

export interface SettledDeposit {
  id: string;
  status: string;
  debtAmount: number;
  holdbackAmount: number;
  refundAmount: number;
}

@Injectable()
export class SettlementService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  async addCharge(tx: Tx, rentalOrderId: string, amount: number): Promise<void> {
    await tx.orderCharge.create({ data: { rental_order_id: rentalOrderId, charge_type: 'OTHER', amount, status: 'PENDING', created_at: this.clock.now() } });
  }

  // D05 rồi D06 hoặc D07, trong giao dịch đóng vận hành đơn. Cọc đang HELD, đơn và cọc đã khóa.
  async settle(tx: Tx, order: RentalOrder, terms: SettlementTerms, incidentPending: boolean): Promise<SettledDeposit> {
    const deposit = await tx.deposit.findUniqueOrThrow({ where: { rental_order_id: order.id } });
    const now = this.clock.now();
    const held = Number(deposit.held_amount);
    const open = { rental_order_id: order.id, status: 'PENDING' };
    const total = Number((await tx.orderCharge.aggregate({ where: open, _sum: { amount: true } }))._sum.amount ?? 0);
    await tx.orderCharge.updateMany({ where: open, data: { status: 'APPLIED' } });

    const debt = Math.max(0, total - held);
    const deducted = Math.min(total, held);
    // D-43: còn sự cố thì giữ toàn bộ số dư, chưa biết sẽ khấu trừ bao nhiêu.
    const holdback = debt > 0 ? 0 : incidentPending ? held - deducted : Math.min(held - deducted, Math.round((held * terms.HOLDBACK_RATE) / 100));
    const status = debt > 0 ? 'DEBT' : 'HOLDBACK';
    const updated = await tx.deposit.update({
      where: { id: deposit.id },
      data: { status, deducted_amount: deducted, holdback_amount: holdback, debt_amount: debt, holdback_until: new Date(now.getTime() + terms.HOLDBACK_DAYS * DAY_MS), version: { increment: 1 } },
    });
    await this.audit.record({ action: 'SETTLE', entityType: 'Deposit', entityId: deposit.id, entityVersion: updated.version, fromState: deposit.status, toState: status, branchId: order.return_branch_id, actorId: null, payload: { transition: debt > 0 ? 'D07' : 'D06', charges: total, holdback, debt } });

    const refundDue = held - deducted - holdback;
    if (total > 0) await this.notify(tx, order, 'DEPOSIT_DEDUCTED', `Đã khấu trừ ${money(deducted)} từ tiền cọc.${debt > 0 ? ` Bạn còn nợ ${money(debt)}.` : ''}`);
    if (refundDue > 0) {
      const branch = await tx.branch.findUniqueOrThrow({ where: { id: order.return_branch_id }, select: { name: true } });
      await this.notify(tx, order, 'CASH_REFUND_DUE', `Bạn được hoàn ${money(refundDue)} tiền cọc, nhận tại quầy ${branch.name}.`);
    }
    return { id: deposit.id, status, debtAmount: debt, holdbackAmount: holdback, refundAmount: refundDue };
  }

  // Sau I04: D08 rồi D06 hoặc D07 khi đang giữ dự phòng, D13 khi còn nợ. Đơn và cọc đã khóa.
  async applyIncident(tx: Tx, orderId: string, amount: number, incidentPending: boolean): Promise<void> {
    const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id: orderId } });
    const deposit = await tx.deposit.findUniqueOrThrow({ where: { rental_order_id: orderId } });
    const record = (version: number, toState: string, payload: Record<string, unknown>) => this.audit.record({
      action: 'INCIDENT_DEDUCTION', entityType: 'Deposit', entityId: deposit.id, entityVersion: version, fromState: deposit.status, toState, branchId: order.return_branch_id, payload,
    });
    if (deposit.status === 'DEBT') {
      if (amount === 0) return;
      const updated = await tx.deposit.update({ where: { id: deposit.id }, data: { debt_amount: { increment: amount }, version: { increment: 1 } } });
      await record(updated.version, 'DEBT', { transition: 'D13', charges: amount, debt: Number(updated.debt_amount) });
      await this.notify(tx, order, 'DEPOSIT_DEDUCTED', `Công nợ tăng thêm ${money(amount)}.`);
      return;
    }
    const current = Number(deposit.holdback_amount);
    const taken = Math.min(amount, current);
    const debt = amount - taken;
    const rest = current - taken;
    const snapshot = await tx.priceSnapshot.findUniqueOrThrow({ where: { rental_order_id: orderId } });
    const rate = (snapshot.policy_values as unknown as SettlementTerms).HOLDBACK_RATE;
    // D-43: còn sự cố khác thì giữ hết; không còn thì giữ tối đa tỷ lệ tính trên cọc gốc.
    const holdback = debt > 0 ? 0 : incidentPending ? rest : Math.min(rest, Math.round((Number(deposit.held_amount) * rate) / 100));
    const status = debt > 0 ? 'DEBT' : 'HOLDBACK';
    const updated = await tx.deposit.update({
      where: { id: deposit.id },
      data: { status, deducted_amount: Number(deposit.deducted_amount) + taken, holdback_amount: holdback, debt_amount: debt, version: { increment: 1 } },
    });
    await record(updated.version, status, { transition: debt > 0 ? 'D07' : 'D06', via: 'D08', charges: amount, holdback, debt });
    if (amount > 0) await this.notify(tx, order, 'DEPOSIT_DEDUCTED', `Đã khấu trừ ${money(taken)} từ tiền cọc.${debt > 0 ? ` Bạn còn nợ ${money(debt)}.` : ''}`);
    const released = rest - holdback;
    if (released > 0) await this.notify(tx, order, 'CASH_REFUND_DUE', `Bạn được hoàn thêm ${money(released)} tiền cọc, nhận tại quầy.`);
  }

  // I06: trả lại phần khấu trừ được giảm; không còn sự cố mở thì D06 chỉ giữ tỷ lệ dự phòng. Đơn và cọc đã khóa.
  async applyDispute(tx: Tx, orderId: string, reduction: number, incidentPending: boolean): Promise<void> {
    const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id: orderId } });
    const deposit = await tx.deposit.findUnique({ where: { rental_order_id: orderId }, include: { payments: true } });
    if (!deposit || !['HOLDBACK', 'DEBT', 'REFUNDED', 'CLEARED'].includes(deposit.status)) {
      if (reduction > 0) throw problems.guardFailed('Cọc đã đóng, chưa hoàn được tại đây', [{ code: 'DEPOSIT_NOT_AVAILABLE', target: 'deposit' }]);
      return;
    }
    let holdback = Number(deposit.holdback_amount);
    let debt = Number(deposit.debt_amount);
    let deducted = Number(deposit.deducted_amount);
    // Công nợ chưa trả được giảm trước, phần còn lại trả từ số đã khấu trừ.
    const cut = deposit.status === 'DEBT' ? Math.min(reduction, remainingDebt(deposit, deposit.payments)) : 0;
    const back = reduction - cut;
    if (back > deducted) throw problems.guardFailed('Phần giảm gồm cả công nợ khách đã trả, chưa hoàn được tại đây', [{ code: 'DEBT_ALREADY_PAID', target: 'newAmount' }]);
    debt -= cut;
    deducted -= back;
    let released = 0;
    if (deposit.status === 'HOLDBACK') {
      const snapshot = await tx.priceSnapshot.findUniqueOrThrow({ where: { rental_order_id: orderId } });
      const rate = (snapshot.policy_values as unknown as SettlementTerms).HOLDBACK_RATE;
      const total = holdback + back;
      holdback = incidentPending ? total : Math.min(total, Math.round((Number(deposit.held_amount) * rate) / 100));
      released = total - holdback;
    } else if (deposit.status !== 'DEBT') released = back;
    if (reduction === 0 && released === 0) return;
    const updated = await tx.deposit.update({ where: { id: deposit.id }, data: { holdback_amount: holdback, debt_amount: debt, deducted_amount: deducted, version: { increment: 1 } } });
    await this.audit.record({ action: 'DISPUTE_ADJUSTMENT', entityType: 'Deposit', entityId: deposit.id, entityVersion: updated.version, branchId: order.return_branch_id, payload: { reduction, debtCut: cut, holdback, debt } });
    if (released > 0) await this.notify(tx, order, 'CASH_REFUND_DUE', `Bạn được hoàn thêm ${money(released)} tiền cọc, nhận tại quầy.`);
  }

  // D09: hết thời gian giữ. Gọi trong giao dịch đã khóa đơn và cọc.
  async releaseHoldback(tx: Tx, order: RentalOrder, depositId: string): Promise<void> {
    const now = this.clock.now();
    const updated = await tx.deposit.update({ where: { id: depositId }, data: { status: 'REFUNDED', closed_at: now, version: { increment: 1 } } });
    await this.audit.record({ action: 'HOLDBACK_RELEASE', entityType: 'Deposit', entityId: depositId, entityVersion: updated.version, fromState: 'HOLDBACK', toState: 'REFUNDED', branchId: order.return_branch_id, actorId: null, payload: { transition: 'D09' } });
    const amount = Number(updated.holdback_amount);
    if (amount > 0) await this.notify(tx, order, 'CASH_REFUND_DUE', `Hết thời gian giữ cọc dự phòng, bạn được hoàn thêm ${money(amount)} tại quầy.`);
  }

  // D14: đã trả đủ, hết thời gian giữ, không còn sự cố mở.
  async clearDebt(tx: Tx, order: RentalOrder, depositId: string): Promise<void> {
    const updated = await tx.deposit.update({ where: { id: depositId }, data: { status: 'CLEARED', closed_at: this.clock.now(), version: { increment: 1 } } });
    await this.audit.record({ action: 'DEBT_CLEARED', entityType: 'Deposit', entityId: depositId, entityVersion: updated.version, fromState: 'DEBT', toState: 'CLEARED', branchId: order.return_branch_id, actorId: null, payload: { transition: 'D14' } });
  }

  // D15: ROM xóa phần nợ còn lại, chuyển thu ngoài hệ thống (BR-S39).
  async writeOff(tx: Tx, order: RentalOrder, depositId: string, amount: number, staffId: string, reason: string): Promise<void> {
    const updated = await tx.deposit.update({
      where: { id: depositId },
      data: { status: 'WRITTEN_OFF', written_off_amount: amount, written_off_by_staff_id: staffId, writeoff_reason: reason, closed_at: this.clock.now(), version: { increment: 1 } },
    });
    await this.audit.record({ action: 'WRITE_OFF', entityType: 'Deposit', entityId: depositId, entityVersion: updated.version, fromState: 'DEBT', toState: 'WRITTEN_OFF', branchId: order.return_branch_id, payload: { transition: 'D15', amount, reason } });
  }

  async notify(tx: Tx, order: RentalOrder, type: string, content: string): Promise<void> {
    await tx.notification.create({ data: { recipient_account_id: order.customer_id, notif_type: type, channel: 'IN_APP', ref_type: 'RentalOrder', ref_id: order.id, sent_at: this.clock.now(), content } });
  }
}

const money = (amount: number): string => `${amount.toLocaleString('vi-VN')} đ`;
