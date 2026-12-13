import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import { formatMoneyShort } from '@vehicleops/domain';
import { KPI_META, kpiTone } from './highlight';
import type { Kpi, KpiKey } from './types';

export function formatKpi(key: KpiKey, v: number | null): string {
  if (v === null) return '—';
  const kind = KPI_META[key].kind;
  if (kind === 'money') return formatMoneyShort(v);
  if (kind === 'rate') return `${Math.round(v * 100)}%`;
  if (kind === 'hours') return `${v.toLocaleString('vi-VN')} giờ`;
  return v.toLocaleString('vi-VN');
}

/** Thẻ số liệu kèm so sánh kỳ trước; viền màu theo quy tắc tô sáng. Màu không phải kênh duy nhất: có mũi tên và chữ. */
export function KpiCard({ metric, kpi, comparable }: { metric: KpiKey; kpi: Kpi; comparable: boolean }) {
  const change = kpi.changePercent;
  // Chưa có kỳ trước thì không có cơ sở để gọi là có lợi hay bất lợi: giữ màu trung tính.
  const tone = comparable && change !== null ? kpiTone(metric, kpi) : 'neutral';
  const Arrow = change === null || change === 0 ? ArrowRight : change > 0 ? ArrowUp : ArrowDown;
  return (
    <article className={`kpi-card kpi-card--${tone}`} aria-label={KPI_META[metric].label}>
      <span className="text-small text-muted">{KPI_META[metric].label}</span>
      <span className="kpi-card__num">{formatKpi(metric, kpi.value)}</span>
      {comparable ? (
        <span className="text-small kpi-card__delta">
          <Arrow size={14} aria-hidden="true" />
          {change === null ? 'Chưa có kỳ trước để so sánh' : `${change > 0 ? '+' : ''}${change.toLocaleString('vi-VN')}% so với kỳ trước`}
          {tone === 'good' ? ' · có lợi' : tone === 'attention' ? ' · bất lợi' : ''}
        </span>
      ) : null}
    </article>
  );
}
