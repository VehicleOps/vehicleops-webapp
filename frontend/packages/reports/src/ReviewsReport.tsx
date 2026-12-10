import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, EmptyState, SkeletonList } from '@vehicleops/ui';
import { periodRange, ReportPeriodBar } from './OperationsReport';
import type { BranchLite, PeriodKey, ReviewsData as Report } from './types';

const COMMENT_LABEL = { vehicle: 'Phương tiện', staff: 'Nhân viên', overall: 'Trải nghiệm chung' } as const;
const avg = (n: number | null) => (n === null ? '—' : n.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 2 }));

/** QT-19 Đánh giá dịch vụ (báo cáo): điểm trung bình, phân bố sao, nhận xét gần đây, so sánh kỳ trước. Chỉ xem. */
export function ReviewsReport({ branches, initialBranchId = '' }: { branches: BranchLite[]; initialBranchId?: string }) {
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [branchId, setBranchId] = useState(initialBranchId);
  const query = useQuery({
    queryKey: ['reports', 'reviews', branchId, period],
    queryFn: async () => (await internalApi.get<Report>('/reports/service-reviews', { query: { ...periodRange(period), ...(branchId && { branchId }) } })).data,
  });
  const r = query.data;
  const maxCount = Math.max(1, ...(r?.current.distribution.map((d) => d.count) ?? [1]));
  const diff = r && r.current.average !== null && r.previous.average !== null ? +(r.current.average - r.previous.average).toFixed(2) : null;
  return (
    <div className="stack">
      <ReportPeriodBar period={period} onPeriod={setPeriod} branches={branches} branchId={branchId} onBranch={setBranchId} />
      {query.isPending ? <SkeletonList rows={4} /> : null}
      {query.isError ? <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner> : null}
      {r && r.current.count === 0 ? <EmptyState title="Chưa có đánh giá trong kỳ này" body="Thử chọn kỳ dài hơn hoặc chi nhánh khác." /> : null}
      {r && r.current.count > 0 ? (
        <>
          <div className="kpi-grid">
            <article className="kpi-card kpi-card--neutral" aria-label="Điểm trung bình">
              <span className="text-small text-muted">Điểm trung bình</span>
              <span className="kpi-card__num">{avg(r.current.average)} / 5</span>
              <span className="text-small kpi-card__delta">{diff === null ? 'Chưa có kỳ trước để so sánh' : `${diff > 0 ? '+' : ''}${diff.toLocaleString('vi-VN')} điểm so với kỳ trước (${avg(r.previous.average)})`}</span>
            </article>
            <article className="kpi-card kpi-card--neutral" aria-label="Số đánh giá">
              <span className="text-small text-muted">Số đánh giá</span>
              <span className="kpi-card__num">{r.current.count}</span>
              <span className="text-small kpi-card__delta">Kỳ trước: {r.previous.count}</span>
            </article>
          </div>
          <section className="card stack" aria-label="Phân bố số sao">
            <h2 className="text-h2" style={{ margin: 0 }}>Phân bố số sao</h2>
            {[...r.current.distribution].reverse().map((d) => (
              <div key={d.rating} className="row">
                <span style={{ width: 56 }}>{d.rating} sao</span>
                <meter min={0} max={maxCount} value={d.count} style={{ flex: 1 }} aria-label={`${d.rating} sao`} />
                <span style={{ width: 32, textAlign: 'right' }}>{d.count}</span>
              </div>
            ))}
          </section>
          <section className="card stack" aria-label="Nhận xét gần đây">
            <h2 className="text-h2" style={{ margin: 0 }}>Nhận xét gần đây</h2>
            {r.recentComments.length === 0 ? <p className="text-muted" style={{ margin: 0 }}>Chưa có nhận xét.</p> : (
              <ul className="plain-list">
                {r.recentComments.map((c, n) => (
                  <li key={n}>
                    <span className="text-body-strong">{c.rating} sao</span> <span className="text-small text-muted">{formatDateTime(c.at)}</span>
                    {(Object.keys(COMMENT_LABEL) as (keyof typeof COMMENT_LABEL)[]).filter((k) => c.comments[k]).map((k) => <div key={k}><span className="text-muted">{COMMENT_LABEL[k]}: </span>{c.comments[k]}</div>)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
