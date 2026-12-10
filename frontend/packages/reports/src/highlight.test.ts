import { describe, expect, it } from 'vitest';
import { chartMarks, kpiTone } from './highlight';

const k = (value: number, previous: number) => ({ value, previous, changePercent: null });

describe('quy tắc tô sáng báo cáo', () => {
  it('đổi từ 10% trở lên mới viền; có lợi thì good, bất lợi thì attention', () => {
    expect(kpiTone('revenue', k(109, 100))).toBe('neutral');
    expect(kpiTone('revenue', k(110, 100))).toBe('good');
    expect(kpiTone('revenue', k(80, 100))).toBe('attention');
  });
  it('chỉ số bất lợi khi tăng: sự cố giảm 12,5% là good (dữ liệu mẫu của đặc tả)', () => {
    expect(kpiTone('incidents', k(7, 8))).toBe('good');
    expect(kpiTone('incidents', k(9, 8))).toBe('attention');
  });
  it('tỷ lệ dùng ngưỡng 5 điểm phần trăm', () => {
    expect(kpiTone('utilizationRate', k(0.54, 0.5))).toBe('neutral');
    expect(kpiTone('utilizationRate', k(0.45, 0.5))).toBe('attention');
  });
  it('thiếu kỳ trước hoặc chỉ số trung tính thì không tô', () => {
    expect(kpiTone('revenue', { value: 10, previous: null, changePercent: null })).toBe('neutral');
    expect(kpiTone('averageRentalHours', k(10, 1))).toBe('neutral');
  });
  it('biểu đồ đánh dấu cao nhất, thấp nhất và ngày lệch quá 25%', () => {
    const m = chartMarks([100, 100, 100, 100, 100, 100, 130]);
    expect(m.max).toBe(6);
    expect(m.min).toBe(0);
    expect(m.outliers.has(6)).toBe(false);
    expect(chartMarks([100, 100, 100, 200]).outliers.has(3)).toBe(true);
  });
});
