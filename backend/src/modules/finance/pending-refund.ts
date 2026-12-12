type Amounts = { status: string; held_amount: unknown; deducted_amount: unknown; refunded_amount: unknown };

const CLOSED = ['REFUNDED', 'FORFEITED', 'CLEARED'];

// Khoản tiền mặt còn phải trả khách tại quầy: tính ra, không lưu (ERD-27). `method` là cách đã thu cọc.
export function pendingCashRefund(deposit: Amounts, method: string | undefined): number {
  if (method !== 'CASH' || !CLOSED.includes(deposit.status)) return 0;
  return Math.max(0, Number(deposit.held_amount) - Number(deposit.deducted_amount) - Number(deposit.refunded_amount));
}

// Ai là nguyên nhân hủy (D-37): lỗi của cơ sở thì hoàn đủ, không áp mốc H.
export const CANCEL_CAUSES = ['FACILITY', 'CUSTOMER_REQUEST'] as const;
export type CancelCause = (typeof CANCEL_CAUSES)[number];
