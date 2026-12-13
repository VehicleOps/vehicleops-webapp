/*
 * Tên, ký hiệu và chủ đề hiển thị của tham số chính sách (CLAUDE.md Mục 1.5, GD-01). API chỉ trả mã, giá trị, đơn vị và miền,
 * nên nhãn tiếng Việt nằm ở giao diện. Mã lạ rơi về nhãn trung tính để không hiện mã kỹ thuật.
 */
export interface ParamLabel { symbol: string; name: string; topic: string }

const L = (symbol: string, name: string, topic: string): ParamLabel => ({ symbol, name, topic });

export const TOPICS = ['Đặt và hủy', 'Trả xe', 'Sự cố', 'Cọc', 'Ca', 'Bảo dưỡng', 'Khác'] as const;

export const PARAM_LABELS: Record<string, ParamLabel> = {
  H: L('H', 'Mốc hủy được hoàn toàn bộ cọc, tính trước giờ nhận', 'Đặt và hủy'),
  W: L('W', 'Thời gian chờ khách đến nhận', 'Đặt và hủy'),
  P: L('P', 'Giữ chỗ tạm chờ đặt cọc trực tuyến', 'Đặt và hủy'),
  FORFEIT_RATE: L('—', 'Mức mất cọc giữ chỗ khi hủy muộn hoặc không đến', 'Đặt và hủy'),
  G: L('G', 'Ân hạn trả xe trễ', 'Trả xe'),
  M: L('M', 'Trễ quá mốc này thì tính thêm một ngày', 'Trả xe'),
  X: L('X', 'Trễ quá mốc này mà không liên lạc được thì xử lý như mất xe', 'Trả xe'),
  ENERGY_MIN: L('—', 'Ngưỡng năng lượng khi bàn giao', 'Trả xe'),
  K: L('K', 'Hạn khiếu nại kết quả sự cố', 'Sự cố'),
  COMPLAINT_WINDOW_DAYS: L('K', 'Hạn khiếu nại kết quả sự cố', 'Sự cố'),
  HANDOVER_ACK_MINUTES: L('T', 'Hạn xác nhận bàn giao ca', 'Ca'),
  ONE_WAY_FEE: L('—', 'Phí trả xe khác chi nhánh', 'Trả xe'),
  HOLDBACK_RATE: L('—', 'Tỷ lệ giữ cọc dự phòng', 'Cọc'),
  HOLDBACK_DAYS: L('—', 'Thời gian giữ cọc dự phòng', 'Cọc'),
  BUFFER_MINUTES: L('—', 'Khoảng đệm quay vòng xe', 'Trả xe'),
  DOCUMENT_RETENTION_DAYS: L('—', 'Thời gian lưu giấy tờ định danh', 'Khác'),
  V: L('V', 'Thời hạn xác minh sự cố, tính từ khi ghi nhận', 'Sự cố'),
  T: L('T', 'Hạn xác nhận bàn giao ca', 'Ca'),
  L: L('L', 'Ngưỡng lệnh bảo dưỡng liên tiếp', 'Bảo dưỡng'),
  N: L('N', 'Nhắc trước khi hết hạn đăng kiểm, bảo hiểm', 'Bảo dưỡng'),
  THETA: L('θ', 'Ngưỡng rủi ro chuyển đơn sang chờ duyệt', 'AI'),
  RP02_ENABLED: L('—', 'Dùng tỷ lệ rủi ro khách hàng và gợi ý mẫu xe', 'AI'),
  RP01_ENABLED: L('—', 'Dùng đề xuất AI cho phương án sự cố', 'AI'),
  RP02_TIMEOUT: L('—', 'Thời gian chờ tỷ lệ rủi ro khách hàng', 'AI'),
  RP01_TIMEOUT: L('—', 'Thời gian chờ đề xuất phương án sự cố', 'AI'),
};

export function labelOf(key: string): ParamLabel {
  return PARAM_LABELS[key] ?? L('—', 'Tham số khác', 'Khác');
}

export const TERMS_KINDS: Record<string, string> = {
  RENTAL_TERMS: 'Điều khoản thuê xe',
  SERVICE_PROCESSING: 'Xử lý dữ liệu để cung cấp dịch vụ thuê xe',
  IDENTITY_DOCUMENTS: 'Lưu giấy tờ định danh và giấy phép lái xe',
  MARKETING: 'Nhận thông tin ưu đãi',
  AI_PERSONALIZATION: 'Gợi ý mẫu xe phù hợp bằng AI',
};

const vietnamDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
export const today = () => vietnamDate.format(new Date());

const UNIT: Record<string, string> = { vnd: 'đồng', gio: 'giờ', phut: 'phút', ngay: 'ngày', giay: 'giây', lenh: 'lệnh', '%': '%', '': '' };
export function unitLabel(unit: string): string {
  return UNIT[unit] ?? unit;
}

/** Giải thích ràng buộc chéo của API (`CROSS_CONSTRAINT`, GD-01b) bằng câu tiếng Việt, theo tham số bị vi phạm. */
export function crossMessage(target: string, limit?: number): string {
  if (target === 'G') return `Ân hạn trả trễ không được vượt khoảng đệm quay vòng${limit ? ` (${limit} phút)` : ''}.`;
  if (target === 'M' || target === 'X') return 'Mốc tính thêm một ngày (M) phải nhỏ hơn mốc xử lý như mất xe (X).';
  if (target === 'BUFFER_MINUTES') return 'Khoảng đệm quay vòng xe phải bằng hoặc dài hơn thời gian ân hạn trả trễ.';
  if (target === 'HOLDBACK_DAYS') return 'Thời gian giữ cọc dự phòng phải bằng hoặc dài hơn hạn khiếu nại.';
  if (target === 'K' || target === 'COMPLAINT_WINDOW_DAYS') return `Hạn khiếu nại không được dài hơn thời gian giữ cọc dự phòng${limit ? ` (${limit} ngày)` : ''}.`;
  return 'Giá trị vi phạm ràng buộc giữa các tham số.';
}
