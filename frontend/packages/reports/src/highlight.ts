import type { Kpi, KpiKey } from './types';

/** Chiều có lợi của từng chỉ số: `up` là tăng thì tốt, `down` là giảm thì tốt, `neutral` không tô sáng. */
export const KPI_META: Record<KpiKey, { label: string; kind: 'money' | 'count' | 'rate' | 'hours'; good: 'up' | 'down' | 'neutral' }> = {
  revenue: { label: 'Doanh thu', kind: 'money', good: 'up' },
  orders: { label: 'Số đơn', kind: 'count', good: 'up' },
  utilizationRate: { label: 'Tỷ lệ sử dụng xe', kind: 'rate', good: 'up' },
  averageRentalHours: { label: 'Thời gian thuê trung bình', kind: 'hours', good: 'neutral' },
  incidents: { label: 'Sự cố', kind: 'count', good: 'down' },
  overdueOrders: { label: 'Đơn quá hạn', kind: 'count', good: 'down' },
  cancelledOrders: { label: 'Đơn hủy, không đến', kind: 'count', good: 'down' },
};

export type Tone = 'good' | 'attention' | 'neutral';

/**
 * Quy tắc tô sáng thẻ (CLAUDE.md Mục 7.4 QT-18): đổi từ 10% trở lên, hoặc từ 5 điểm phần trăm với chỉ số dạng tỷ lệ;
 * viền good nếu có lợi, attention nếu bất lợi.
 */
export function kpiTone(key: KpiKey, kpi: Kpi): Tone {
  const meta = KPI_META[key];
  if (meta.good === 'neutral' || kpi.value === null || kpi.previous === null) return 'neutral';
  const delta = kpi.value - kpi.previous;
  const big = meta.kind === 'rate' ? Math.round(Math.abs(delta) * 1000) / 1000 >= 0.05 : kpi.previous === 0 ? delta !== 0 : Math.abs(delta / kpi.previous) >= 0.1;
  if (!big) return 'neutral';
  const favourable = meta.good === 'up' ? delta > 0 : delta < 0;
  return favourable ? 'good' : 'attention';
}

/** Ngày cao nhất, thấp nhất và ngày lệch quá 25% so với trung bình kỳ (Mục 7.4 QT-18). */
export function chartMarks(values: number[]): { max: number; min: number; outliers: Set<number> } {
  if (values.length === 0) return { max: -1, min: -1, outliers: new Set() };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  let max = 0;
  let min = 0;
  values.forEach((v, i) => { if (v > values[max]!) max = i; if (v < values[min]!) min = i; });
  const outliers = new Set<number>();
  if (mean > 0) values.forEach((v, i) => { if (Math.abs(v - mean) / mean > 0.25) outliers.add(i); });
  return { max, min, outliers };
}
