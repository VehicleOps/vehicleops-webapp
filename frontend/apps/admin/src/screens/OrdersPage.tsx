import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime, formatMoney, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Button, DataTable, EmptyState, Select, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { BRANCH_PARAM, useBranches } from '../lib';
import type { ListResponse, OrderRow } from '../types';

const STATUSES = ['PENDING_APPROVAL', 'CONFIRMED', 'IN_PROGRESS', 'OVERDUE', 'RETURNED', 'OPERATIONALLY_CLOSED', 'SETTLED', 'REJECTED', 'CANCELLED', 'NO_SHOW'];

/**
 * QT-03 Danh sách đơn thuê. Lọc, tìm kiếm (từ 3 ký tự), sắp xếp và phân trang đều ở máy chủ (Mục 19.20).
 */
export function OrdersPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const branchId = params.get(BRANCH_PARAM) ?? '';
  const [status, setStatus] = useState('');
  const [text, setText] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const branches = useBranches();
  const q = text.trim();
  const query = useQuery({
    queryKey: ['rental-orders', 'list', status, branchId, q, from, to, page],
    queryFn: async () => (await internalApi.get<ListResponse<OrderRow>>('/rental-orders', {
      query: { page, pageSize: 20, sort: '-pickupAt', ...(status && { status }), ...(branchId && { branchId }), ...(q.length >= 3 && { q }), ...(from && { from }), ...(to && { to }) },
    })).data,
    placeholderData: (prev) => prev,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? 0;
  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name.replace(/^Chi nhánh /, 'CN ') ?? id;

  return (
    <div className="stack">
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Đơn thuê</h1>
        <Button kind="secondary" onClick={() => navigate({ pathname: '/don/tien-coc', search: params.toString() })}>Tiền cọc và công nợ</Button>
      </div>
      <div className="filter-bar">
        <Select label="Trạng thái" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Tất cả</option>
          {STATUSES.map((s) => <option key={s} value={s}>{statusPresentation('RentalOrder', s).label}</option>)}
        </Select>
        <TextInput label="Tìm theo mã đơn, tên khách, điện thoại hoặc biển số" value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} hint="Nhập ít nhất 3 ký tự" />
        <TextInput label="Nhận từ ngày" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextInput label="Đến ngày" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={5} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Không có đơn phù hợp" body="Thử đổi bộ lọc hoặc khoảng ngày." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Danh sách đơn thuê" rows={rows} rowKey={(o) => o.id} onRowClick={(o) => navigate(`/don/${o.id}`)}
          columns={[
            { key: 'id', header: 'Mã đơn', render: (o) => o.id },
            { key: 'customer', header: 'Khách', render: (o) => o.customerName ?? o.customerId },
            { key: 'vehicle', header: 'Xe', render: (o) => (o.vehicle ? `${o.vehicle.modelName} · ${o.vehicle.plate}` : 'Chưa gán xe') },
            { key: 'branch', header: 'Chi nhánh', render: (o) => branchName(o.pickupBranchId) },
            { key: 'pickup', header: 'Nhận', render: (o) => formatDateTime(o.pickupAt) },
            { key: 'return', header: 'Trả', render: (o) => formatDateTime(o.returnAt) },
            { key: 'status', header: 'Trạng thái', render: (o) => <StatusBadge {...statusPresentation('RentalOrder', o.status)} /> },
            { key: 'amount', numeric: true, header: 'Tiền thuê', render: (o) => o.priceSnapshot ? formatMoney(o.priceSnapshot.rentalAmount) : 'Chưa chốt giá' },
          ]}
          actions={(o) => (o.status === 'CONFIRMED' ? <Button kind="secondary" onClick={() => navigate(`/don/${o.id}/doi-xe`)}>Đổi xe / Hủy</Button> : null)} />
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} đơn</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
    </div>
  );
}
