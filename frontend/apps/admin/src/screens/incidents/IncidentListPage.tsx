import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime, incidentTypeLabel, priorityPresentation, severityPresentation, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Button, DataTable, EmptyState, Select, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { ErrorBanner } from '../../ErrorBanner';
import { BRANCH_PARAM, useNow } from '../../lib';
import type { Incident, ListResponse, ProposalTier } from '../../types';

const STATUSES = ['RECORDED', 'VERIFIED', 'PROPOSAL', 'PROCESSED', 'DISPUTED', 'CLOSED'];
type Row = Incident & { proposal?: ProposalTier | null };

/** "Quá hạn x phút" màu attention khi sự cố chưa xác minh quá hạn V (Mục 7.4 QT-12). */
function Deadline({ i, now }: { i: Row; now: number }) {
  if (i.status !== 'RECORDED' || !i.verifyDeadlineAt) return <span className="text-muted">—</span>;
  const left = new Date(i.verifyDeadlineAt).getTime() - now;
  if (left >= 0) return <span>{formatDateTime(i.verifyDeadlineAt)}</span>;
  const minutes = Math.max(1, Math.floor(-left / 60_000));
  const text = minutes >= 60 ? `Quá hạn ${Math.floor(minutes / 60)} giờ ${minutes % 60} phút` : `Quá hạn ${minutes} phút`;
  return <span className="text-attention text-body-strong">{text}</span>;
}

/** QT-12 Danh sách sự cố. Mức độ lấy từ phương án đã duyệt, chưa có thì từ đề xuất. */
export function IncidentListPage() {
  const navigate = useNavigate();
  const now = useNow();
  const [params] = useSearchParams();
  const branchId = params.get(BRANCH_PARAM) ?? '';
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['incidents', 'admin-list', status, branchId, page],
    queryFn: async () => (await internalApi.get<ListResponse<Row>>('/incidents', { query: { page, pageSize: 20, ...(status && { status }), ...(branchId && { branchId }) } })).data,
    placeholderData: (prev) => prev,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? 0;
  const level = (i: Row) => i.decision ?? i.proposal ?? (i.severity && i.priority ? { severity: i.severity, priority: i.priority } : null);
  const overdue = (i: Row) => i.status === 'RECORDED' && !!i.verifyDeadlineAt && new Date(i.verifyDeadlineAt).getTime() < now;

  return (
    <div className="stack">
      <div className="filter-bar">
        <Select label="Trạng thái" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Tất cả</option>
          {STATUSES.map((s) => <option key={s} value={s}>{statusPresentation('Incident', s).label}</option>)}
        </Select>
      </div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={5} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có sự cố" body="Sự cố mới sẽ hiện ở đây." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Danh sách sự cố" rows={rows} rowKey={(i) => i.id}
          columns={[
            { key: 'id', header: 'Mã', render: (i) => i.id },
            { key: 'type', header: 'Loại', render: (i) => incidentTypeLabel(i.type) },
            { key: 'vehicle', header: 'Xe', render: (i) => i.vehiclePlate ?? '—' },
            { key: 'customer', header: 'Khách', render: (i) => i.customerName ?? '—' },
            { key: 'returned', header: 'Người trả xe', render: (i) => i.returnedByName ?? '—' },
            { key: 'order', header: 'Đơn', render: (i) => i.rentalOrderId ?? '—' },
            { key: 'sev', header: 'Mức độ nghiêm trọng', render: (i) => { const l = level(i); return l ? <StatusBadge {...severityPresentation(l.severity)} /> : <span className="text-muted">—</span>; } },
            { key: 'pri', header: 'Mức ưu tiên', render: (i) => { const l = level(i); return l ? <StatusBadge {...priorityPresentation(l.priority)} /> : <span className="text-muted">—</span>; } },
            { key: 'deadline', header: 'Hạn xác minh', render: (i) => <Deadline i={i} now={now} /> },
            { key: 'status', header: 'Trạng thái', render: (i) => <StatusBadge {...statusPresentation('Incident', i.status)} /> },
          ]}
          actions={(i) => (
            <>
              {overdue(i) ? <Button kind="secondary" onClick={() => navigate(`/su-co/phan-cong?incident=${i.id}`)}>Phân công xác minh</Button> : null}
              {i.status === 'PROCESSED' ? <Button kind="secondary" onClick={() => navigate(`/su-co/phan-cong?incident=${i.id}`)}>Phân công</Button> : null}
              <Button kind="secondary" onClick={() => navigate(`/su-co/${i.id}/xet-duyet`)}>{i.status === 'PROPOSAL' ? 'Xét duyệt' : 'Xem chi tiết'}</Button>
              {i.status === 'DISPUTED' ? <Button kind="secondary" onClick={() => navigate(`/hop-thu/DISPUTE~${i.id}`)}>Giải quyết khiếu nại</Button> : null}
            </>
          )} />
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} sự cố</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
    </div>
  );
}
