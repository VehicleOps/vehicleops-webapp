import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { formatDateTime, incidentTypeLabel, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, EmptyState, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { opsQueue, useQueuedCommands } from '../offline';
import { useNow } from '../lib';
import { useBranchVehicles } from '../queries';
import type { Incident, ListResponse } from '../types';

const HOUR = 3_600_000;
const PAGE_SIZE = 20;

/** Hạn xác minh còn lại; chỉ có nghĩa khi sự cố chưa xác minh (V giờ kể từ khi ghi nhận). */
export function VerifyDeadline({ incident, now }: { incident: Pick<Incident, 'status' | 'verifyDeadlineAt'>; now: number }) {
  if (incident.status !== 'RECORDED' || !incident.verifyDeadlineAt) return null;
  const left = new Date(incident.verifyDeadlineAt).getTime() - now;
  const tone = left < 0 ? 'attention' : left < HOUR ? 'attention' : 'neutral';
  const label = left < 0 ? 'Quá hạn xác minh' : left < HOUR ? 'Sắp hết hạn xác minh' : `Hạn xác minh ${formatDateTime(incident.verifyDeadlineAt)}`;
  return <StatusBadge tone={tone} label={label} />;
}

/** TN-15 Danh sách sự cố của chi nhánh: xe, đơn, thời điểm ghi nhận, hạn xác minh, trạng thái. */
export function IncidentListPage() {
  const now = useNow();
  // Tải sẵn danh sách xe để màn ghi nhận vẫn chọn được xe khi mất mạng.
  useBranchVehicles();
  const duplicates = useQueuedCommands().filter((c) => c.path === '/incidents' && c.failure?.code === 'INCIDENT_ALREADY_EXISTS');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['incidents', 'list', page],
    queryFn: async () => (await internalApi.get<ListResponse<Incident>>('/incidents', { query: { page, pageSize: PAGE_SIZE } })).data,
    placeholderData: (prev) => prev,
  });
  const items = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? items.length;
  return (
    <div className="stack">
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Sự cố</h1>
        <Link to="/su-co/moi" className="btn btn--primary btn--md">Ghi nhận sự cố</Link>
      </div>
      {duplicates.map((c) => (
        <Banner key={c.id} tone="attention" action={<Button kind="secondary" onClick={() => void opsQueue.discard(c.id)}>Bỏ bản chờ gửi</Button>}>
          Mã sự cố đã được dùng. Hãy đối chiếu với <Link className="link" to={`/su-co/${c.recordKey.slice(9)}`}>sự cố trên máy chủ</Link> trước khi bỏ bản chờ gửi.
        </Banner>
      ))}
      {query.isPending ? <SkeletonList rows={3} /> : query.isError ? <ErrorBanner error={query.error} onRetry={() => void query.refetch()} /> : items.length === 0 ? (
        <EmptyState icon={TriangleAlert} title="Chưa có sự cố" body="Sự cố của chi nhánh sẽ hiện ở đây." action={<Link to="/su-co/moi" className="btn btn--secondary btn--md">Ghi nhận sự cố</Link>} />
      ) : (
        <ul className="plain-list" style={{ listStyle: 'none', padding: 0 }}>
          {items.map((i) => {
            const status = statusPresentation('Incident', i.status);
            return (
              <li key={i.id}>
                <Link to={`/su-co/${i.id}`} className="work-row">
                  <span>
                    <span className="text-title">{i.id} · {incidentTypeLabel(i.type)}</span>
                    <span className="text-small text-muted work-row__line">
                      {i.vehiclePlate ?? (i.vehicleId ? `Xe ${i.vehicleId}` : 'Chưa gắn xe')}{i.customerName ? ` · ${i.customerName}` : ''}{i.returnedByName ? ` · Người trả: ${i.returnedByName}` : ''}{i.rentalOrderId ? ` · Đơn ${i.rentalOrderId}` : ''} · Ghi nhận {formatDateTime(i.createdAt)}
                    </span>
                  </span>
                  <span className="row">
                    <VerifyDeadline incident={i} now={now} />
                    <StatusBadge tone={status.tone} label={status.label} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {total > PAGE_SIZE || page > 1 ? (
        <div className="row row--between">
          <span className="text-small text-muted">Trang {page} · {total} sự cố</span>
          <span className="row">
            <Button kind="secondary" size="md" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
            <Button kind="secondary" size="md" disabled={page * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
          </span>
        </div>
      ) : null}
      <Button kind="ghost" size="md" onClick={() => void query.refetch()}>Tải lại</Button>
    </div>
  );
}
