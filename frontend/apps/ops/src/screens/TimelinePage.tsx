import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { EmptyState, SkeletonList } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import type { ListResponse, TimelineItem } from '../types';

/** TN-11 Dòng thời gian đơn: chỉ đọc. Mã chuyển trạng thái không hiện, chỉ nhãn tiếng Việt (Mục 0.2). */
export function TimelinePage() {
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['orders', id, 'timeline'],
    queryFn: async () => {
      const data = (await internalApi.get<ListResponse<TimelineItem> | TimelineItem[]>(`/rental-orders/${id}/timeline`)).data;
      return Array.isArray(data) ? data : data.items;
    },
  });
  return (
    <div className="stack">
      <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Dòng thời gian</h1>
      {query.isPending ? <SkeletonList rows={5} /> : query.isError ? <ErrorBanner error={query.error} onRetry={() => void query.refetch()} /> : query.data.length === 0 ? (
        <EmptyState title="Chưa có sự kiện" body="Sự kiện của đơn sẽ hiện ở đây." />
      ) : (
        <ol className="timeline">
          {query.data.map((t, i) => (
            <li key={`${t.at}-${i}`} className="card">
              <p className="text-title" style={{ margin: 0 }}>{t.label ?? 'Cập nhật'}</p>
              <p className="text-small text-muted" style={{ margin: 0 }}>{formatDateTime(t.at)} · {t.actorName ?? t.actor}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
