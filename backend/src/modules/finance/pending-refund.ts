type Amounts = { status: string; held_amount: unknown; deducted_amount: unknown; holdback_amount: unknown; refunded_amount: unknown };

const CLOSED = ['REFUNDED', 'FORFEITED', 'CLEARED'];

// Khoản tiền mặt còn phải trả khách tại quầy: tính ra, không lưu (ERD-27). `method` là cách đã thu cọc.
export function pendingCashRefund(deposit: Amounts, method: string | undefined): number {
  const keeping = deposit.status === 'HOLDBACK';
  if (method !== 'CASH' || (!keeping && !CLOSED.includes(deposit.status))) return 0;
  return Math.max(0, Number(deposit.held_amount) - Number(deposit.deducted_amount) - (keeping ? Number(deposit.holdback_amount) : 0) - Number(deposit.refunded_amount));
}

// Công nợ còn lại = nợ lúc quyết toán − đã trả − đã xóa (view v_deposit_debt của nhóm).
export function remainingDebt(deposit: { debt_amount: unknown; written_off_amount: unknown }, payments: { purpose: string; direction: string; status: string; amount: unknown }[]): number {
  const paid = payments.filter((p) => p.purpose === 'DEBT_PAYMENT' && p.status === 'SUCCESS').reduce((sum, p) => sum + (p.direction === 'IN' ? 1 : -1) * Number(p.amount), 0);
  return Number(deposit.debt_amount) - paid - Number(deposit.written_off_amount);
}

// Ai là nguyên nhân hủy (D-37): lỗi của cơ sở thì hoàn đủ, không áp mốc H.
export const CANCEL_CAUSES = ['FACILITY', 'CUSTOMER_REQUEST'] as const;
export type CancelCause = (typeof CANCEL_CAUSES)[number];
