import { describe, expect, it } from 'vitest';
import { lateCharge, rentalCharge } from '../src/modules/rental/pricing';
import { bonusMalus } from '../src/modules/rental/risk';

const rates = { dailyRate: 800_000, hourlyRate: 120_000 };
const M = 4;
const HOUR = 3600_000;

describe('tiền thuê (Q-01)', () => {
  it.each([
    ['30 phút làm tròn thành một giờ', 0.5, 0, 1, 120_000],
    ['đủ một ngày', 24, 1, 0, 800_000],
    ['một ngày thêm một phút tính một giờ lẻ', 24 + 1 / 60, 1, 1, 920_000],
    ['giờ lẻ bằng M tính giá giờ', 28, 1, 4, 1_280_000],
    ['giờ lẻ quá M tính thêm một ngày', 28.5, 2, 0, 1_600_000],
  ])('%s', (_name, hours, days, extraHours, amount) => {
    expect(rentalCharge(hours * HOUR, rates, M)).toMatchObject({ days, extraHours, amount });
  });

  it('giờ lẻ không vượt giá một ngày', () => {
    expect(rentalCharge(3 * HOUR, { dailyRate: 300_000, hourlyRate: 120_000 }, M).amount).toBe(300_000);
  });
});

describe('phí trễ (Q-02)', () => {
  const due = new Date('2026-12-01T10:00:00+07:00');
  const after = (minutes: number) => new Date(due.getTime() + minutes * 60_000);

  it('trong ân hạn và trả sớm thì không tính', () => {
    for (const minutes of [-60, 0, 30]) expect(lateCharge(due, after(minutes), 30, rates, M)).toEqual({ lateHours: 0, amount: 0 });
  });

  it('phần sau ân hạn tính cùng công thức, không hệ số phạt', () => {
    expect(lateCharge(due, after(31), 30, rates, M)).toEqual({ lateHours: 1, amount: 120_000 });
    expect(lateCharge(due, after(30 + 5 * 60), 30, rates, M)).toEqual({ lateHours: 5, amount: 800_000 });
  });
});

describe('Bonus-Malus (D-35, T-33)', () => {
  const clean = (n: number) => Array.from({ length: n }, () => ({ liableIncidents: 0 }));
  const incident = (n: number) => Array.from({ length: n }, () => ({ liableIncidents: 1 }));

  it.each([
    ['khách mới', [], null],
    ['một lượt sạch', clean(1), 15],
    ['8 lượt sạch rồi 2 lượt có sự cố', [...clean(8), ...incident(2)], 40],
    ['20 lượt sạch rồi 4 lượt có sự cố', [...clean(20), ...incident(4)], 80],
    ['1 sự cố rồi 3 lượt sạch', [...incident(1), ...clean(3)], 25],
    ['không vượt 100', incident(6), 100],
    ['hai sự cố trong một lượt', [{ liableIncidents: 2 }], 60],
  ])('%s', (_name, rentals, expected) => {
    expect(bonusMalus(rentals)).toBe(expected);
  });
});
