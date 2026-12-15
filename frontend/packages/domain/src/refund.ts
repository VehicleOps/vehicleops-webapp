import type { StatusPresentation } from './status';

/** Sau D09 máy chủ giữ số dự phòng ban đầu để đối soát lịch sử. */
export function activeHoldback(deposit: { status: string; holdbackAmount: number }): number {
  return deposit.status === 'HOLDBACK' ? deposit.holdbackAmount : 0;
}

export type RefundStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';
export type RefundChannel = 'VNPAY' | 'CASH';

const REFUND_STATUS: Record<RefundStatus, StatusPresentation> = {
  PENDING: { label: 'Đang hoàn', tone: 'waiting' },
  SUCCEEDED: { label: 'Đã hoàn', tone: 'good' },
  FAILED: { label: 'Hoàn không thành công', tone: 'attention' },
};

/** Nhãn và nhóm màu của khoản hoàn tiền; giá trị lạ về neutral. */
export function refundStatusPresentation(status: string): StatusPresentation {
  return REFUND_STATUS[status as RefundStatus] ?? { label: status, tone: 'neutral' };
}

const REFUND_REASON: Record<string, string> = {
  ORDER_CANCELLED: 'Hoàn cọc khi hủy đơn',
  DEPOSIT_SETTLEMENT: 'Hoàn cọc sau quyết toán',
  HOLDBACK_RELEASED: 'Hoàn cọc giữ dự phòng',
  DISPUTE_ADJUSTED: 'Hoàn sau khi giải quyết khiếu nại',
  LATE_PAYMENT_AFTER_CANCEL: 'Hoàn khoản thanh toán đến sau khi đơn đã hủy',
};

export function refundReasonLabel(reason: string): string {
  return REFUND_REASON[reason] ?? 'Hoàn tiền';
}

export function refundChannelLabel(channel: string): string {
  return channel === 'CASH' ? 'Tiền mặt tại quầy' : 'Qua cổng thanh toán';
}
