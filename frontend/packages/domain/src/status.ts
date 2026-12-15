/** Nhóm màu của badge và banner (CLAUDE.md Mục 9.1). */
export type Tone = 'neutral' | 'waiting' | 'active' | 'good' | 'attention' | 'warning';

export interface StatusPresentation {
  label: string;
  tone: Tone;
}

export type FsmName =
  | 'RentalOrder'
  | 'Vehicle'
  | 'Incident'
  | 'Deposit'
  | 'MaintenanceOrder'
  | 'ShiftHandover'
  | 'Inspection';

/**
 * Nhãn tiếng Việt và nhóm màu của trạng thái FSM (Mục 9.6).
 * Nhóm warning không dùng cho trạng thái FSM nên không xuất hiện ở đây.
 */
const STATUS: Record<FsmName, Record<string, StatusPresentation>> = {
  RentalOrder: {
    PENDING_APPROVAL: { label: 'Chờ duyệt', tone: 'waiting' },
    CONFIRMED: { label: 'Đã xác nhận', tone: 'active' },
    IN_PROGRESS: { label: 'Đang thuê', tone: 'active' },
    OVERDUE: { label: 'Quá hạn', tone: 'attention' },
    RETURNED: { label: 'Đã nhận lại', tone: 'active' },
    OPERATIONALLY_CLOSED: { label: 'Đã đóng vận hành', tone: 'active' },
    SETTLED: { label: 'Đã tất toán', tone: 'good' },
    REJECTED: { label: 'Bị từ chối', tone: 'neutral' },
    CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
    NO_SHOW: { label: 'Không đến nhận', tone: 'neutral' },
  },
  Vehicle: {
    AVAILABLE: { label: 'Sẵn sàng', tone: 'good' },
    RESERVED: { label: 'Đã giữ cho đơn', tone: 'active' },
    IN_USE: { label: 'Đang cho thuê', tone: 'active' },
    RETURNED_INSPECTING: { label: 'Đang kiểm tra', tone: 'waiting' },
    CLEANING: { label: 'Vệ sinh, kiểm tra sẵn sàng', tone: 'waiting' },
    MAINTENANCE: { label: 'Bảo dưỡng', tone: 'waiting' },
    OUT_OF_SERVICE: { label: 'Ngưng khai thác', tone: 'attention' },
    RETIRED: { label: 'Đã thanh lý', tone: 'neutral' },
  },
  Incident: {
    RECORDED: { label: 'Mới lập', tone: 'neutral' },
    VERIFIED: { label: 'Đã xác minh', tone: 'active' },
    PROPOSAL: { label: 'Chờ ROM duyệt', tone: 'waiting' },
    PROCESSED: { label: 'Đã xử lý', tone: 'active' },
    DISPUTED: { label: 'Đang khiếu nại', tone: 'attention' },
    CLOSED: { label: 'Đã đóng', tone: 'good' },
  },
  Deposit: {
    PENDING: { label: 'Chờ đặt cọc', tone: 'neutral' },
    HELD: { label: 'Đang giữ cọc', tone: 'active' },
    HOLDBACK: { label: 'Giữ cọc dự phòng', tone: 'active' },
    SETTLING: { label: 'Đang quyết toán', tone: 'waiting' },
    DEBT: { label: 'Còn công nợ', tone: 'attention' },
    REFUNDED: { label: 'Đã hoàn cọc', tone: 'good' },
    CLEARED: { label: 'Đã thanh toán đủ', tone: 'good' },
    WRITTEN_OFF: { label: 'Đã xóa nợ', tone: 'good' },
    FORFEITED: { label: 'Mất cọc giữ chỗ', tone: 'neutral' },
    CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
  },
  MaintenanceOrder: {
    OPEN: { label: 'Mới lập', tone: 'neutral' },
    IN_PROGRESS: { label: 'Đang sửa nội bộ', tone: 'active' },
    AT_GARAGE: { label: 'Tại garage', tone: 'active' },
    COMPLETED: { label: 'Hoàn tất', tone: 'good' },
    CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
  },
  ShiftHandover: {
    DRAFT: { label: 'Nháp', tone: 'neutral' },
    SUBMITTED: { label: 'Đã gửi', tone: 'waiting' },
    DISCREPANCY: { label: 'Có chênh lệch', tone: 'attention' },
    ESCALATED: { label: 'Chuyển quản lý', tone: 'attention' },
    ACKNOWLEDGED: { label: 'Đã tiếp nhận', tone: 'good' },
    RESOLVED: { label: 'Đã giải quyết', tone: 'good' },
  },
  Inspection: {
    IN_PROGRESS: { label: 'Đang ghi nhận', tone: 'neutral' },
    RECORDED: { label: 'Chờ khách xác nhận', tone: 'waiting' },
    CONFIRMED: { label: 'Đã xác nhận', tone: 'good' },
    COMPARED: { label: 'Đã đối chiếu', tone: 'good' },
    VOIDED: { label: 'Đã hủy', tone: 'neutral' },
  },
};

/**
 * Trả nhãn và nhóm màu cho một giá trị FSM. Giá trị lạ (backend thêm trạng thái mới)
 * rơi về neutral kèm giá trị gốc để màn không vỡ; giá trị gốc chỉ là phương án cuối.
 */
export function statusPresentation(fsm: FsmName, value: string): StatusPresentation {
  return STATUS[fsm][value] ?? { label: value, tone: 'neutral' };
}

/** Cọc có thể đã đóng trước lúc chi tiền, hoặc còn chờ tất toán sau khi trả hết nợ. */
export function depositPresentation(deposit: { status: string; debtAmount: number }, pendingCashRefund?: number): StatusPresentation {
  if (pendingCashRefund && pendingCashRefund > 0) return { label: 'Chờ hoàn cọc tại quầy', tone: 'waiting' };
  if (deposit.status === 'DEBT' && deposit.debtAmount === 0) return { label: 'Đã trả đủ công nợ, chờ tất toán', tone: 'waiting' };
  if (deposit.status === 'REFUNDED' && pendingCashRefund === undefined) return { label: 'Đã quyết toán cọc', tone: 'neutral' };
  return statusPresentation('Deposit', deposit.status);
}

export type SeverityLevel = 'Thấp' | 'Trung bình' | 'Cao' | 'Rất cao';
export type PriorityLevel = 'Khẩn nhất' | 'Khẩn' | 'Không khẩn' | 'Không cần xử lý';

/** Mức độ nghiêm trọng và mức ưu tiên của sự cố (Mục 9.6). `strong` là chữ đậm. */
export const SEVERITY_PRESENTATION: Record<SeverityLevel, { tone: Tone; strong: boolean }> = {
  Thấp: { tone: 'neutral', strong: false },
  'Trung bình': { tone: 'active', strong: false },
  Cao: { tone: 'attention', strong: false },
  'Rất cao': { tone: 'attention', strong: true },
};

export const PRIORITY_PRESENTATION: Record<PriorityLevel, { tone: Tone; strong: boolean }> = {
  'Khẩn nhất': { tone: 'attention', strong: true },
  Khẩn: { tone: 'attention', strong: false },
  'Không khẩn': { tone: 'active', strong: false },
  'Không cần xử lý': { tone: 'neutral', strong: false },
};
