export interface ReservationJob {
  requestId: string;
}

// Tác vụ giữ lịch giữ lâu hơn thư để còn tra được khi có sự cố; thử lại nhanh vì yêu cầu sau cùng mẫu đang chờ.
export const RESERVATION_JOB = { retryLimit: 3, retryDelay: 1, retryBackoff: false, retentionSeconds: 86_400, deleteAfterSeconds: 86_400 } as const;
