import { describe, expect, it } from 'vitest';
import {
  describeProblem,
  formatDateTime,
  formatDateTimeWithRelative,
  formatMoney,
  formatMoneyShort,
  formatRelative,
  formatRates,
  formatRentalDuration,
  statusPresentation,
} from './index';

describe('formatRentalDuration', () => {
  it('ghép ngày và giờ lẻ', () => {
    expect(formatRentalDuration(2, 0)).toBe('2 ngày');
    expect(formatRentalDuration(1, 4)).toBe('1 ngày 4 giờ');
    expect(formatRentalDuration(0, 3)).toBe('3 giờ');
  });
  it('đơn giá kèm giá giờ khi có', () => {
    expect(formatRates(150000)).toBe('150.000 đ / ngày');
    expect(formatRates(150000, 30000)).toBe('150.000 đ / ngày · 30.000 đ / giờ');
  });
});

describe('formatMoney', () => {
  it('dùng dấu chấm phân cách nghìn và hậu tố đ', () => {
    expect(formatMoney(1_200_000)).toBe('1.200.000 đ');
    expect(formatMoney(0)).toBe('0 đ');
  });
});

describe('formatMoneyShort', () => {
  it('dưới 1 triệu dùng k VNĐ', () => {
    expect(formatMoneyShort(850_000)).toBe('850 k VNĐ');
  });
  it('từ 1 triệu dùng tr VNĐ với dấu phẩy thập phân', () => {
    expect(formatMoneyShort(1_250_000)).toBe('1,3 tr VNĐ');
    expect(formatMoneyShort(12_000_000)).toBe('12 tr VNĐ');
  });
});

describe('thời gian', () => {
  it('đổi ISO có múi giờ sang giờ Việt Nam', () => {
    expect(formatDateTime('2026-12-10T02:00:00Z')).toBe('09:00 10/12/2026');
  });
  it('nửa đêm hiện 00, không hiện 24', () => {
    expect(formatDateTime('2026-12-10T17:05:00Z')).toBe('00:05 11/12/2026');
  });
  it('thời gian tương đối', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    expect(formatRelative('2026-12-10T09:48:00Z', now)).toBe('12 phút trước');
    expect(formatRelative('2026-12-10T07:00:00Z', now)).toBe('3 giờ trước');
    expect(formatRelative('2026-12-10T09:59:40Z', now)).toBe('vừa xong');
    expect(formatRelative('2026-11-01T00:00:00Z', now)).toBe('');
  });
  it('ghép ngày giờ với thời gian tương đối', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    expect(formatDateTimeWithRelative('2026-12-10T09:48:00Z', now)).toBe('16:48 10/12/2026 · 12 phút trước');
  });
});

describe('statusPresentation', () => {
  it('cùng nhãn khác nhóm màu theo FSM', () => {
    expect(statusPresentation('RentalOrder', 'CONFIRMED').tone).toBe('active');
    expect(statusPresentation('Inspection', 'CONFIRMED').tone).toBe('good');
  });
  it('trả giá trị gốc với trạng thái chưa biết', () => {
    expect(statusPresentation('Vehicle', 'NEW_STATE')).toEqual({ label: 'NEW_STATE', tone: 'neutral' });
  });
});

describe('describeProblem', () => {
  it('phân biệt hai loại 409', () => {
    expect(describeProblem({ status: 409, code: 'SCHEDULE_CONFLICT' }).kind).toBe('schedule-conflict');
    expect(describeProblem({ status: 409, code: 'INVALID_TRANSITION' }).kind).toBe('invalid-transition');
  });
  it('429 nêu số giây chờ', () => {
    expect(describeProblem({ status: 429, retryAfterSeconds: 30 }).message).toContain('30 giây');
  });
  it('5xx rơi về mất kết nối', () => {
    expect(describeProblem({ status: 503 }).kind).toBe('connection');
  });
});
