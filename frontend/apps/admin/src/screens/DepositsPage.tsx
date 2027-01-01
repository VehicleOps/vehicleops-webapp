import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { activeHoldback, depositPresentation, formatDateTime, formatMoney, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Button, DataTable, EmptyState, Select, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { BRANCH_PARAM } from '../lib';
import type { DepositDetail, ListResponse } from '../types';
import { DebtPane } from './DecisionPanes';

const STATUSES = ['DEBT', 'WRITTEN_OFF', 'PENDING', 'HELD', 'SETTLING', 'HOLDBACK', 'REFUNDED', 'CLEARED', 'FORFEITED', 'CANCELLED'];
const PAGE_SIZE = 20;

export function DepositsPage() {
  const [params] = useSearchParams();
  const branchId = params.get(BRANCH_PARAM) ?? '';
  return (
    <div className="stack">
      <Link className="link" to={{ pathname: '/don', search: params.toString() }}>← Đơn thuê</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Tiền cọc và công nợ</h1>
      <DepositList key={branchId} branchId={branchId} />
    </div>
  );
}

function DepositList({ branchId }: { branchId: string }) {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['deposits', 'list', branchId, filter, page],
    queryFn: async () => (await internalApi.get<ListResponse<DepositDetail>>('/deposits', {
      query: {
        page, pageSize: PAGE_SIZE, ...(branchId && { branchId }),
        ...(filter === 'overdue' ? { overdue: 'true' } : filter && { status: filter }),
      },
    })).data,
  });
  if (selected) {
    const back = () => setSelected(null);
    return (
      <>
        <div><Button kind="secondary" onClick={back}>← Danh sách tiền cọc</Button></div>
        <DebtPane depositId={selected} onBack={back} />
      </>
    );
  }
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? 0;
  return (
    <>
      <div className="filter-bar">
        <Select label="Trạng thái cọc" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="">Tất cả</option>
          <option value="overdue">Công nợ quá hạn</option>
          {STATUSES.map((s) => <option key={s} value={s}>{statusPresentation('Deposit', s).label}</option>)}
        </Select>
      </div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={5} /> : null}
      {query.isSuccess && !rows.length ? <EmptyState title="Không có khoản cọc phù hợp" body="Thử đổi trạng thái hoặc chi nhánh." /> : null}
      {rows.length ? (
        <DataTable caption="Danh sách tiền cọc" rows={rows} rowKey={(d) => d.id}
          columns={[
            { key: 'order', header: 'Đơn thuê', render: (d) => <Link className="link" to={{ pathname: `/don/${d.rentalOrderId}`, search: branchId ? new URLSearchParams({ [BRANCH_PARAM]: branchId }).toString() : '' }}>{d.rentalOrderId}</Link> },
            { key: 'status', header: 'Trạng thái', render: (d) => d.overdueDebt && d.debtAmount > 0 ? <StatusBadge tone="attention" label="Công nợ quá hạn" /> : <StatusBadge {...depositPresentation(d)} /> },
            { key: 'amount', numeric: true, header: 'Tiền cọc', render: (d) => formatMoney(d.amount) },
            { key: 'hold', numeric: true, header: 'Giữ dự phòng', render: (d) => formatMoney(activeHoldback(d)) },
            { key: 'until', header: 'Hết hạn giữ', render: (d) => d.holdbackUntil ? formatDateTime(d.holdbackUntil) : '—' },
            { key: 'debt', numeric: true, header: 'Còn nợ', render: (d) => formatMoney(d.debtAmount) },
          ]}
          actions={(d) => <Button kind="secondary" onClick={() => setSelected(d.id)}>Xem chi tiết</Button>} />
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} khoản cọc</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * PAGE_SIZE >= total} onClick={() => setPage(page + 1)}>Trang sau</Button>
      </div>
    </>
  );
}
