import { useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { formatMoneyShort } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, EmptyState, Select, SkeletonList } from '@vehicleops/ui';
import { KpiCard, formatKpi } from './KpiCard';
import { TrendChart } from './TrendChart';
import { KPI_META } from './highlight';
import type { BranchLite, KpiKey, OperationsData as Report, PeriodKey, ReportProps } from './types';

const KEYS: KpiKey[] = ['revenue', 'utilizationRate', 'orders', 'averageRentalHours', 'incidents', 'overdueOrders'];
const PERIODS: { key: PeriodKey; label: string }[] = [{ key: 'today', label: 'Hôm nay' }, { key: '7d', label: '7 ngày' }, { key: 'month', label: 'Tháng' }];

/** Khoảng thời gian của kỳ báo cáo, tính theo giờ Việt Nam (UTC+7). */
export function periodRange(period: PeriodKey, now = new Date()): { from: string; to: string } {
  const vn = new Date(now.getTime() + 7 * 3600e3);
  const day = vn.toISOString().slice(0, 10);
  const to = now.toISOString();
  if (period === 'today') return { from: new Date(`${day}T00:00:00+07:00`).toISOString(), to };
  if (period === '7d') return { from: new Date(now.getTime() - 7 * 86400e3).toISOString(), to };
  return { from: new Date(`${day.slice(0, 8)}01T00:00:00+07:00`).toISOString(), to };
}

export function ReportPeriodBar({ period, onPeriod, branches, branchId, onBranch }: {
  period: PeriodKey; onPeriod: (p: PeriodKey) => void; branches: BranchLite[]; branchId: string; onBranch: (id: string) => void;
}) {
  return (
    <div className="filter-bar">
      <div className="row" role="group" aria-label="Kỳ báo cáo">
        {PERIODS.map((p) => <Button key={p.key} kind={period === p.key ? 'primary' : 'secondary'} size="md" aria-pressed={period === p.key} onClick={() => onPeriod(p.key)}>{p.label}</Button>)}
      </div>
      <Select label="Chi nhánh" value={branchId} onChange={(e) => onBranch(e.target.value)}>
        <option value="">Tất cả chi nhánh</option>
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </Select>
    </div>
  );
}

export function useReportFilters(filters: ReportProps['filters'], defaultPeriod: PeriodKey) {
  const [period, onPeriod] = useState<PeriodKey>(defaultPeriod);
  const [branchId, onBranch] = useState('');
  return filters ?? { period, onPeriod, branchId, onBranch };
}

function reportQuery(branchId: string, period: PeriodKey, range: ReturnType<typeof periodRange>) {
  return { queryKey: ['reports', 'operations', branchId, period], queryFn: async () => (await internalApi.get<Report>('/reports/operations', { query: { ...range, compareTo: 'previous', ...(branchId && { branchId }) } })).data };
}

/**
 * QT-18 Báo cáo vận hành, dùng chung cho Quản trị và Quản trị chính sách (GD-05a, chỉ xem): bộ chọn kỳ và chi nhánh,
 * thẻ chỉ số có so sánh kỳ trước, biểu đồ xu hướng, bảng theo chi nhánh.
 */
export function OperationsReport({ branches, filters }: ReportProps) {
  const { branchId, period, onBranch, onPeriod } = useReportFilters(filters, '7d');
  const range = periodRange(period);
  const query = useQuery(reportQuery(branchId, period, range));
  const perBranch = useQueries({ queries: branchId ? [] : branches.map((b) => reportQuery(b.id, period, range)) });
  const r = query.data;
  return (
    <div className="stack">
      <ReportPeriodBar period={period} onPeriod={onPeriod} branches={branches} branchId={branchId} onBranch={onBranch} />
      {query.isPending ? <SkeletonList rows={4} /> : null}
      {query.isError ? <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner> : null}
      {r?.empty ? <EmptyState title="Không có dữ liệu trong kỳ này" body="Thử chọn kỳ dài hơn hoặc chi nhánh khác." /> : null}
      {r && !r.empty ? (
        <>
          <div className="kpi-grid">
            {KEYS.map((k) => <KpiCard key={k} metric={k} kpi={r.kpis[k]} comparable />)}
          </div>
          <div className="report-split">
            <TrendChart title="Doanh thu theo ngày" points={r.series.map((s) => ({ label: s.date.slice(8, 10) + '/' + s.date.slice(5, 7), value: s.revenue }))} format={formatMoneyShort} emptyText="Chưa có doanh thu trong kỳ này" />
            {!branchId && branches.length > 1 ? (
              <section className="stack" aria-label="Theo chi nhánh">
                <h2 className="text-h2" style={{ margin: 0 }}>Theo chi nhánh</h2>
                <table className="diff-table">
                  <thead><tr><th>Chi nhánh</th>{(['revenue', 'orders', 'utilizationRate', 'incidents'] as KpiKey[]).map((k) => <th key={k}>{KPI_META[k].label}</th>)}</tr></thead>
                  <tbody>
                    {branches.map((b, i) => {
                      if (perBranch[i]?.isError) return (
                        <tr key={b.id}><td>{b.name}</td><td colSpan={4}>Không tải được dữ liệu. <Button kind="secondary" onClick={() => void perBranch[i]?.refetch()}>Thử lại</Button></td></tr>
                      );
                      const d = perBranch[i]?.data;
                      return <tr key={b.id}><td>{b.name}</td>{(['revenue', 'orders', 'utilizationRate', 'incidents'] as KpiKey[]).map((k) => <td key={k}>{d ? formatKpi(k, d.kpis[k].value) : '…'}</td>)}</tr>;
                    })}
                  </tbody>
                </table>
              </section>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
