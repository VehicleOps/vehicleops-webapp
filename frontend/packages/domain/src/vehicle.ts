/*
 * Nhãn tiếng Việt cho mã loại xe, nhiên liệu, hộp số mà API trả.
 * Tập mã loại xe là đề xuất đã chốt ngày 06/12/2026 (CLAUDE.md Mục 19.10): loại gắn với nguồn năng lượng,
 * số chỗ nằm ở `seats`. Mã lạ rơi về nhãn trung tính để không hiện mã kỹ thuật.
 */
const VEHICLE_TYPE_LABEL: Record<string, string> = {
  XE_MAY: 'Xe máy',
  XE_MAY_DIEN: 'Xe máy điện',
  O_TO: 'Ô tô',
  O_TO_DIEN: 'Ô tô điện',
};

const FUEL_LABEL: Record<string, string> = { XANG: 'Xăng', DIEN: 'Điện', DAU: 'Dầu' };
const TRANSMISSION_LABEL: Record<string, string> = { AT: 'Số tự động', MT: 'Số sàn' };

export function vehicleTypeLabel(code: string): string {
  return VEHICLE_TYPE_LABEL[code] ?? 'Phương tiện khác';
}
export function fuelLabel(code: string): string {
  return FUEL_LABEL[code] ?? 'Khác';
}
export function transmissionLabel(code: string): string {
  return TRANSMISSION_LABEL[code] ?? 'Khác';
}

/** Các loại xe để lọc ở KH-04, theo thứ tự hiển thị. */
export const VEHICLE_TYPE_OPTIONS = Object.entries(VEHICLE_TYPE_LABEL).map(([value, label]) => ({ value, label }));

/** Đơn vị của tham số chính sách (`unit` do API trả) sang cách đọc tiếng Việt. */
const UNIT_LABEL: Record<string, string> = { gio: 'giờ', phut: 'phút', ngay: 'ngày', '%': '%' };
export function unitLabel(unit: string): string {
  return UNIT_LABEL[unit] ?? unit;
}
