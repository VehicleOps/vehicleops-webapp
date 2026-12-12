const VN_OFFSET_MS = 7 * 3600 * 1000;

// Ngày nghiệp vụ tính theo giờ Việt Nam (docs/backend/02 mục 5.7).
export const vnDateOf = (d: Date): string => new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);

export function isVnDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
}

export const startOfVnDay = (date: string): Date => new Date(new Date(`${date}T00:00:00Z`).getTime() - VN_OFFSET_MS);
export const startOfNextVnDay = (date: string): Date => new Date(startOfVnDay(date).getTime() + 24 * 3600 * 1000);

const INSTANT = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

// Thời điểm ISO 8601 bắt buộc có múi giờ, để không phụ thuộc múi giờ của máy chủ.
export function parseInstant(value: string): Date | null {
  const match = INSTANT.exec(value);
  if (!match || !isVnDate(match[1]!)) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}
