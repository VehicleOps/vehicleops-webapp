import { PRIORITY_PRESENTATION, SEVERITY_PRESENTATION } from './status';
import type { PriorityLevel, SeverityLevel, Tone } from './status';
/** Loại sự cố khách được báo (KH-16). Mã theo demo-api; Phụ lục API chưa liệt kê tập giá trị. */
const INCIDENT_TYPE_LABEL: Record<string, string> = {
  DAMAGE: 'Hư hỏng, va quệt',
  ACCIDENT: 'Tai nạn',
  BREAKDOWN: 'Xe hỏng, không chạy được',
  VEHICLE_LOST: 'Mất xe',
  TRAFFIC_VIOLATION: 'Vi phạm giao thông',
  OTHER: 'Khác',
};

export function incidentTypeLabel(code: string): string {
  return INCIDENT_TYPE_LABEL[code] ?? 'Khác';
}

/** Các loại khách chọn được khi gửi sự cố; vi phạm giao thông do cơ sở ghi nhận qua phạt nguội (UC-21). */
export const CUSTOMER_INCIDENT_TYPES = ['DAMAGE', 'ACCIDENT', 'BREAKDOWN', 'VEHICLE_LOST', 'OTHER'].map((value) => ({
  value,
  label: INCIDENT_TYPE_LABEL[value] ?? 'Khác',
}));

const SEVERITY_BY_CODE: Record<string, SeverityLevel> = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao', VERY_HIGH: 'Rất cao' };
const PRIORITY_BY_CODE: Record<string, PriorityLevel> = { MOST_URGENT: 'Khẩn nhất', URGENT: 'Khẩn', NOT_URGENT: 'Không khẩn', NOT_NEEDED: 'Không cần xử lý' };

export interface LevelPresentation { label: string; tone: Tone; strong: boolean }

// Sự cố do Hệ thống ghi (sai lệch khi nhận lại, mất xe) chưa ai đánh giá; không được hiện thành "Thấp".
const UNASSESSED = 'UNASSESSED';
const NOT_ASSESSED: LevelPresentation = { label: 'Chưa đánh giá', tone: 'neutral', strong: false };

/** Mức độ nghiêm trọng theo mã API → nhãn và màu (Mục 9.6). Mã lạ về "Thấp" để màn không vỡ. */
export function severityPresentation(code: string): LevelPresentation {
  if (code === UNASSESSED) return NOT_ASSESSED;
  const label = SEVERITY_BY_CODE[code] ?? 'Thấp';
  return { label, ...SEVERITY_PRESENTATION[label] };
}

/** Mức ưu tiên theo mã API → nhãn và màu (Mục 9.6). */
export function priorityPresentation(code: string): LevelPresentation {
  if (code === UNASSESSED) return NOT_ASSESSED;
  const label = PRIORITY_BY_CODE[code] ?? 'Không cần xử lý';
  return { label, ...PRIORITY_PRESENTATION[label] };
}
