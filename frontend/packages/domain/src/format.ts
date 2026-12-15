const TIME_ZONE = 'Asia/Ho_Chi_Minh';

const numberFormat = new Intl.NumberFormat('vi-VN');
const shortFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

/** C-76 dùng thang 0–100. Riêng API demo trả tỷ lệ 0–1 cho cả điểm và ngưỡng. */
export function formatRiskPercent(value: number, demo: boolean): string {
  return `${numberFormat.format(demo ? Math.round(value * 100) : value)}%`;
}

/** Tiền trong màn nghiệp vụ: `1.200.000 đ`. Đầu vào là số nguyên VNĐ từ API. */
export function formatMoney(amount: number): string {
  return `${numberFormat.format(amount)} đ`;
}

/**
 * Tiền trong báo cáo: dưới 1.000.000 là `x k VNĐ`, từ 1.000.000 là `x,y tr VNĐ`.
 * Ngưỡng là [PROPOSED] ở CLAUDE.md Mục 11.8.
 */
export function formatMoneyShort(amount: number): string {
  if (Math.abs(amount) >= 1_000_000) return `${shortFormat.format(amount / 1_000_000)} tr VNĐ`;
  return `${shortFormat.format(amount / 1_000)} k VNĐ`;
}

/** Thời gian tính tiền theo API: `2 ngày 4 giờ`, `3 giờ`, `1 ngày`. */
export function formatRentalDuration(days: number, extraHours = 0): string {
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ngày`);
  if (extraHours > 0) parts.push(`${extraHours} giờ`);
  return parts.length ? parts.join(' ') : '0 giờ';
}

/** Đơn giá thuê: `150.000 đ / ngày`, kèm giá giờ khi API trả. */
export function formatRates(dailyRate: number, hourlyRate?: number): string {
  return hourlyRate ? `${formatMoney(dailyRate)} / ngày · ${formatMoney(hourlyRate)} / giờ` : `${formatMoney(dailyRate)} / ngày`;
}

const partsFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hourCycle: 'h23',
});

/** `HH:mm dd/MM/yyyy` theo giờ Việt Nam, từ chuỗi ISO 8601 có múi giờ hoặc Date. */
export function formatDateTime(value: string | Date): string {
  const parts = Object.fromEntries(
    partsFormat.formatToParts(new Date(value)).map((p) => [p.type, p.value]),
  );
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}/${parts.year}`;
}

/** Thời gian tương đối cho sự kiện gần: "12 phút trước", "2 giờ trước". Quá 7 ngày trả chuỗi rỗng. */
export function formatRelative(value: string | Date, now: Date = new Date()): string {
  const seconds = Math.round((now.getTime() - new Date(value).getTime()) / 1000);
  if (seconds < 0) return '';
  if (seconds < 60) return 'vừa xong';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  return days <= 7 ? `${days} ngày trước` : '';
}

/** `HH:mm dd/MM/yyyy · x phút trước` dùng ở thông báo, Hộp thư quyết định, Việc hôm nay. */
export function formatDateTimeWithRelative(value: string | Date, now: Date = new Date()): string {
  const relative = formatRelative(value, now);
  const absolute = formatDateTime(value);
  return relative ? `${absolute} · ${relative}` : absolute;
}

/** `dd/MM/yyyy` từ ngày `yyyy-MM-dd` (giá trị của ô chọn ngày) hoặc chuỗi ISO. */
export function formatDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : formatDateTime(value).slice(6);
}
