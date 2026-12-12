// Công thức tiền thuê và phí trễ (Q-01, Q-02; FR-05, BR-P03). Hàm thuần: mọi giá trị cấu hình truyền vào.
const HOUR_MS = 3600_000;

export interface UnitRates {
  dailyRate: number;
  hourlyRate: number;
}

export interface Charge {
  days: number;
  extraHours: number;
  hours: number;
  amount: number;
}

// Giờ làm tròn lên, tối thiểu một giờ. Ngày đủ 24 giờ tính giá ngày; giờ lẻ tới M giờ tính giá giờ nhưng
// không vượt giá ngày, quá M giờ tính thêm một ngày.
export function rentalCharge(durationMs: number, rates: UnitRates, maxExtraHours: number): Charge {
  const hours = Math.max(1, Math.ceil(durationMs / HOUR_MS));
  let days = Math.floor(hours / 24);
  let extraHours = hours % 24;
  let extraAmount = Math.min(extraHours * rates.hourlyRate, rates.dailyRate);
  if (extraHours > maxExtraHours) {
    days += 1;
    extraHours = 0;
    extraAmount = 0;
  }
  return { days, extraHours, hours, amount: days * rates.dailyRate + extraAmount };
}

// Phần trễ sau ân hạn G phút tính cùng công thức với tiền thuê, không có hệ số phạt.
export function lateCharge(dueAt: Date, returnedAt: Date, graceMinutes: number, rates: UnitRates, maxExtraHours: number): { lateHours: number; amount: number } {
  const lateMs = returnedAt.getTime() - dueAt.getTime() - graceMinutes * 60_000;
  if (lateMs <= 0) return { lateHours: 0, amount: 0 };
  const charge = rentalCharge(lateMs, rates, maxExtraHours);
  return { lateHours: charge.hours, amount: charge.amount };
}
