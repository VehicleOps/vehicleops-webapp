import { incidentTypeLabel } from './incident';

/** Nhãn nhóm của Hộp thư quyết định (CLAUDE.md Mục 7.4, QT-01). */
export const INBOX_TYPE_LABEL: Record<string, string> = {
  PENDING_APPROVAL: 'Đơn chờ duyệt',
  AI_PROPOSAL: 'Đề xuất xử lý sự cố',
  DISPUTE: 'Khiếu nại',
  MAINTENANCE_FLAG: 'Cờ bảo dưỡng',
  INSPECTION_OBJECTION: 'Biên bản bị phản đối',
  OVERDUE_DEBT: 'Công nợ quá hạn',
  SHIFT_HANDOVER: 'Bàn giao ca',
};

export function inboxTypeLabel(code: string): string {
  return INBOX_TYPE_LABEL[code] ?? 'Việc cần quyết định';
}

/** Thay mã loại sự cố lọt vào câu tóm tắt của máy chủ bằng nhãn tiếng Việt (không hiện mã tiếng Anh trên giao diện). */
export function inboxSummaryText(summary: string): string {
  return summary.replace(/\b(DAMAGE|ACCIDENT|BREAKDOWN|VEHICLE_LOST|TRAFFIC_VIOLATION|OTHER)\b/g, (m) => incidentTypeLabel(m).toLowerCase());
}
