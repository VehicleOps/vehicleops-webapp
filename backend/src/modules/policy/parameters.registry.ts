import type { ProblemDetail } from '../../platform/problem';

// Danh mục tham số chính sách: miền hợp lệ và mặc định theo báo cáo (tab:thamso). Giá trị đang áp dụng
// nằm ở bảng policy_parameter (chỉ thêm); chưa có dòng nào thì dùng mặc định.
export type ParameterGroup = 'BUSINESS' | 'AI';

export interface ParameterSpec {
  key: string;
  group: ParameterGroup;
  unit: string;
  min: number;
  max: number;
  default: number;
  boolean?: boolean;
  customerVisible?: boolean;
}

const b = (key: string, unit: string, min: number, max: number, def: number, customerVisible = false): ParameterSpec => ({ key, group: 'BUSINESS', unit, min, max, default: def, customerVisible });
const ai = (key: string, unit: string, min: number, max: number, def: number, boolean = false): ParameterSpec => ({ key, group: 'AI', unit, min, max, default: def, boolean });

export const PARAMETERS: readonly ParameterSpec[] = [
  b('H', 'gio', 1, 72, 24, true),
  b('W', 'phut', 15, 120, 60),
  b('FORFEIT_RATE', '%', 0, 50, 20, true),
  b('G', 'phut', 0, 60, 30, true),
  b('M', 'gio', 1, 12, 4, true),
  b('X', 'gio', 12, 72, 24),
  b('COMPLAINT_WINDOW_DAYS', 'ngay', 3, 14, 7, true),
  b('V', 'gio', 1, 24, 6),
  b('N', 'ngay', 15, 60, 30),
  b('HANDOVER_ACK_MINUTES', 'phut', 15, 120, 60),
  // Miền chờ nhóm xác nhận (D-34); mặc định 0 để mở one-way mà không tự đặt giá.
  b('ONE_WAY_FEE', 'vnd', 0, 2_000_000, 0, true),
  b('L', 'lenh', 2, 5, 3),
  b('P', 'phut', 15, 30, 15, true),
  b('HOLDBACK_RATE', '%', 10, 50, 30),
  b('HOLDBACK_DAYS', 'ngay', 15, 30, 15),
  b('BUFFER_MINUTES', 'phut', 30, 180, 120),
  b('ENERGY_MIN', '%', 25, 100, 50),
  // View v_identity_document_retention của nhóm đọc khóa này theo ngày; báo cáo ghi miền 1 đến 3 năm.
  b('DOCUMENT_RETENTION_DAYS', 'ngay', 365, 1095, 1095),
  ai('THETA', '%', 10, 90, 30),
  ai('RP02_ENABLED', '', 0, 1, 1, true),
  ai('RP01_ENABLED', '', 0, 1, 1, true),
  ai('RP02_TIMEOUT', 'giay', 1, 3, 1),
  ai('RP01_TIMEOUT', 'giay', 5, 60, 30),
];

export const specOf = (key: string): ParameterSpec | undefined => PARAMETERS.find((p) => p.key === key);

export type CrossRule = ProblemDetail & { code: 'CROSS_CONSTRAINT'; target: string; rule: string; limit?: number };

// Ràng buộc chéo (GD-01b) kiểm trên bộ giá trị sau khi lưu, chỉ các luật có tham số vừa đổi; `target` là tham số vừa đổi.
export function crossConstraintErrors(values: Record<string, number>, changedKey: string): CrossRule[] {
  const v = (k: string) => values[k] ?? specOf(k)!.default;
  const out: CrossRule[] = [];
  const involves = (...keys: string[]) => keys.includes(changedKey);
  if (involves('G', 'BUFFER_MINUTES') && v('G') > v('BUFFER_MINUTES')) {
    out.push({ code: 'CROSS_CONSTRAINT', target: changedKey === 'BUFFER_MINUTES' ? 'BUFFER_MINUTES' : 'G', rule: 'G <= khoảng đệm quay vòng', limit: v('BUFFER_MINUTES') });
  }
  if (involves('M', 'X') && v('M') >= v('X')) out.push({ code: 'CROSS_CONSTRAINT', target: changedKey === 'X' ? 'X' : 'M', rule: 'M < X' });
  if (involves('COMPLAINT_WINDOW_DAYS', 'HOLDBACK_DAYS') && v('COMPLAINT_WINDOW_DAYS') > v('HOLDBACK_DAYS')) {
    out.push({ code: 'CROSS_CONSTRAINT', target: changedKey === 'HOLDBACK_DAYS' ? 'HOLDBACK_DAYS' : 'COMPLAINT_WINDOW_DAYS', rule: 'K <= thời gian giữ cọc dự phòng', limit: v('HOLDBACK_DAYS') });
  }
  return out;
}
