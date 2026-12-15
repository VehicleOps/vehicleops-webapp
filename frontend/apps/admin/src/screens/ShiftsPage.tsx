import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Button, DataTable, EmptyState, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { BRANCH_PARAM, useNow } from '../lib';
import type { Handover, ListResponse } from '../types';

const PAGE_SIZE = 20;

/** QT-04 Theo dõi bàn giao ca: hàng có chênh lệch mở QT-05, hàng quá hạn chưa ai tiếp nhận mở QT-13. */
export function ShiftsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const branchId = params.get(BRANCH_PARAM) ?? '';
  const [date, setDate] = useState('');
  const [page, setPage] = useState(1);
  const now = useNow();
  const query = useQuery({
    queryKey: ['shift-handovers', branchId, date, page],
    queryFn: async () => (await internalApi.get<ListResponse<Handover>>('/shift-handovers', { query: { page, pageSize: PAGE_SIZE, ...(branchId && { branchId }), ...(date && { date }) } })).data,
    placeholderData: (prev) => prev,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? rows.length;
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Theo dõi bàn giao ca</h1>
      <div className="filter-bar"><TextInput label="Ngày gửi" type="date" value={date} onChange={(e) => { setDate(e.target.value); setPage(1); }} /></div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={4} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có bàn giao ca" body="Bàn giao ca của các chi nhánh sẽ hiện ở đây." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Bàn giao ca" rows={rows} rowKey={(h) => h.id}
          columns={[
            { key: 'id', header: 'Mã', render: (h) => h.id },
            { key: 'branch', header: 'Chi nhánh', render: (h) => (h.branchName ?? h.branchId).replace(/^Chi nhánh /, 'CN ') },
            { key: 'shift', header: 'Ca', render: (h) => (h.shift ? `${h.shift.startTime}–${h.shift.endTime}` : '—') },
            { key: 'from', header: 'Người gửi', render: (h) => h.submittedByName ?? h.submittedBy },
            { key: 'to', header: 'Người nhận', render: (h) => h.receiverName ?? 'Chưa tiếp nhận' },
            { key: 'at', header: 'Gửi lúc', render: (h) => (h.submittedAt ? formatDateTime(h.submittedAt) : 'Chưa gửi') },
            { key: 'deadline', header: 'Hạn tiếp nhận', render: (h) => (h.deadlineAt ? (h.status === 'SUBMITTED' && new Date(h.deadlineAt).getTime() < now ? <span className="text-attention">Quá hạn · {formatDateTime(h.deadlineAt)}</span> : formatDateTime(h.deadlineAt)) : '—') },
            { key: 'status', header: 'Trạng thái', render: (h) => <StatusBadge {...statusPresentation('ShiftHandover', h.status)} /> },
          ]}
          actions={(h) => (h.status === 'DISCREPANCY' ? <Button kind="secondary" onClick={() => navigate(`/ca/${h.id}`)}>Xử lý chênh lệch</Button>
            : h.status === 'ESCALATED' ? <Button kind="secondary" onClick={() => navigate(`/ca/${h.id}`)}>Xử lý quá hạn</Button> : null)} />
      ) : null}
      {total > PAGE_SIZE || page > 1 ? (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <span className="text-small text-muted">Trang {page} · {total} bàn giao</span>
          <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
          <Button kind="secondary" disabled={page * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
        </div>
      ) : null}
    </div>
  );
}
