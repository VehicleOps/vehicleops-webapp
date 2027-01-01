import type { Order } from './api/types';

/** Năm bước của một lượt thuê, theo bảng ở đặc tả "Chi tiết đơn". */
export const ORDER_STEPS = ['Đặt xe', 'Đặt cọc', 'Nhận xe', 'Trả xe', 'Tất toán'] as const;

/** Số thứ tự bước hiện tại (1..5); 6 là xong cả năm; null là không hiện tiến trình. */
export function orderProgress(status: Order['status'], depositStatus?: string): number | null {
  switch (status) {
    case 'PENDING_APPROVAL': return 1;
    case 'CONFIRMED': return depositStatus === 'PENDING' ? 2 : 3;
    case 'IN_PROGRESS':
    case 'OVERDUE': return 4;
    case 'RETURNED':
    case 'OPERATIONALLY_CLOSED': return 5;
    case 'SETTLED': return 6;
    default: return null;
  }
}
