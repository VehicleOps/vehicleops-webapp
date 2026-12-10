import { formatDateTime } from '@vehicleops/domain';

/** Tham số tìm xe và đặt xe mang theo giữa KH-00, KH-04, KH-05, KH-06 qua query string (KH-00 mục 4 [PROPOSED]). */
export interface BookingParams {
  branch: string;
  from: string;
  to: string;
  type: string;
}

/** Giá trị `datetime-local` (không múi giờ, giờ Việt Nam) sang ISO 8601 kèm múi giờ +07:00. */
export function toApiIso(local: string): string {
  return `${local}:00+07:00`;
}

/**
 * Ô `datetime-local` hiển thị theo ngôn ngữ của trình duyệt (có thể là mm/dd/yyyy AM), nên hiện lại thời gian
 * đã chọn dưới ô theo định dạng Việt (Mục 11.8).
 */
export function whenHint(local: string): string | undefined {
  if (!local) return undefined;
  const at = new Date(toApiIso(local));
  if (Number.isNaN(at.getTime())) return undefined;
  const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'Asia/Ho_Chi_Minh' }).format(at);
  return `${weekday}, ${formatDateTime(at.toISOString())}`;
}

export function readBooking(params: URLSearchParams): BookingParams {
  return {
    branch: params.get('branch') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    type: params.get('type') ?? '',
  };
}

export function writeBooking(b: Record<string, string | undefined>): URLSearchParams {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(b)) if (v) p.set(k, v);
  return p;
}

/** Nhận xe không ở quá khứ, trả sau nhận (KH-04 mục 8). Trả thông báo lỗi theo trường. */
export function validateTimes(from: string, to: string, now = new Date()): { from?: string; to?: string } {
  const errors: { from?: string; to?: string } = {};
  if (!from) errors.from = 'Chọn thời gian nhận xe.';
  else if (new Date(toApiIso(from)).getTime() < now.getTime()) errors.from = 'Thời gian nhận xe không được ở quá khứ.';
  if (!to) errors.to = 'Chọn thời gian trả xe.';
  else if (from && new Date(toApiIso(to)).getTime() <= new Date(toApiIso(from)).getTime()) {
    errors.to = 'Thời gian trả xe phải sau thời gian nhận xe.';
  }
  return errors;
}

/** Khoảng giá mỗi ngày (VNĐ) của KH-04. API chưa có tham số giá nên lọc trên danh sách `/availability` đã nhận. */
export interface PriceRange { min: number | null; max: number | null }

function readAmount(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export function readPriceRange(params: URLSearchParams): PriceRange {
  return { min: readAmount(params.get('giaTu')), max: readAmount(params.get('giaDen')) };
}

export function priceRangeError(range: PriceRange): string | undefined {
  return range.min !== null && range.max !== null && range.min > range.max ? 'Giá thấp nhất phải nhỏ hơn hoặc bằng giá cao nhất.' : undefined;
}

export function inPriceRange(dailyRate: number, range: PriceRange): boolean {
  return (range.min === null || dailyRate >= range.min) && (range.max === null || dailyRate <= range.max);
}
