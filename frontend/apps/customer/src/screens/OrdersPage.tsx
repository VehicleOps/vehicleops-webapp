import { useState } from 'react';
import { Link } from 'react-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { formatDateTime, statusPresentation } from '@vehicleops/domain';
import { Banner, Button, EmptyState, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { api } from '../api/client';
import type { ListResponse, Order } from '../api/types';
import { useBranches, useVehicleModels } from '../queries';
import { CancelOrderDialog } from './CancelOrderDialog';

const PAGE_SIZE = 20;
/** Đơn đã kết thúc: đã tất toán, đã hủy, bị từ chối, không đến nhận (KH-09 mục 3). */
const FINISHED = new Set(['SETTLED', 'CANCELLED', 'REJECTED', 'NO_SHOW']);

function byPickup(a: Order, b: Order) {
  return new Date(a.pickupAt).getTime() - new Date(b.pickupAt).getTime();
}

function OrderCard({ order, modelName, branchName, onCancel }: { order: Order; modelName: string; branchName: string; onCancel: (id: string) => void }) {
  const status = statusPresentation('RentalOrder', order.status);
  const waitingDeposit = order.status === 'CONFIRMED' && order.deposit?.status === 'PENDING';
  const cancellable = order.allowedActions.includes('cancel');
  return (
    <li className="card stack">
      <div className="row row--between">
        <Link to={`/don/${order.id}`} className="text-title link">{order.id} · {modelName}</Link>
        <StatusBadge tone={status.tone} label={status.label} />
      </div>
      <p className="text-muted" style={{ margin: 0 }}>
        {branchName} · {formatDateTime(order.pickupAt)} đến {formatDateTime(order.returnAt)}
      </p>
      <div className="row">
        {waitingDeposit ? (
          <Link to={`/don/${order.id}/hop-dong`} className="btn btn--primary btn--md">Ký và đặt cọc</Link>
        ) : (
          <Link to={`/don/${order.id}`} className="btn btn--secondary btn--md">Xem chi tiết</Link>
        )}
        {order.allowedActions.includes('extend') ? <Link to={`/don/${order.id}/gia-han`} className="btn btn--secondary btn--md">Gia hạn</Link> : null}
        {order.allowedActions.includes('report-incident') ? <Link to={`/don/${order.id}/su-co/moi`} className="btn btn--secondary btn--md">Báo sự cố</Link> : null}
        {order.allowedActions.includes('review') ? <Link to={`/don/${order.id}/danh-gia`} className="btn btn--secondary btn--md">Đánh giá</Link> : null}
        {cancellable ? <Button kind="ghost" onClick={() => onCancel(order.id)}>Hủy</Button> : null}
      </div>
    </li>
  );
}

/** KH-09 Đơn của tôi (a chờ đặt cọc, b đã giữ cọc, c đang thuê, d rỗng). */
export function OrdersPage() {
  const models = useVehicleModels();
  const branches = useBranches();
  const [cancelId, setCancelId] = useState<string | null>(null);
  const list = useInfiniteQuery({
    queryKey: ['orders', 'list'],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => (await api.get<ListResponse<Order>>('/rental-orders', { query: { page: pageParam, pageSize: PAGE_SIZE } })).data,
    getNextPageParam: (last) => {
      const m = last.meta;
      return m?.page && m.pageSize && m.page * m.pageSize < m.total ? m.page + 1 : undefined;
    },
  });
  // ETag để hủy đơn: đọc lại bản ghi khi mở hộp thoại.
  const cancelOrder = useQuery({
    queryKey: ['orders', cancelId],
    enabled: cancelId !== null,
    gcTime: 0,
    queryFn: async () => {
      const res = await api.get<Order>(`/rental-orders/${cancelId}`);
      return res.etag;
    },
  });

  if (list.isPending) return <SkeletonList rows={4} />;
  if (list.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void list.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }

  const orders = list.data.pages.flatMap((p) => p.items);
  const modelName = (id: string) => models.data?.find((m) => m.id === id)?.name ?? '';
  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name ?? '';
  const active = orders.filter((o) => !FINISHED.has(o.status)).sort(byPickup);
  const finished = orders.filter((o) => FINISHED.has(o.status)).sort(byPickup).reverse();

  if (orders.length === 0) {
    return (
      <EmptyState icon={ClipboardList} title="Bạn chưa có đơn nào" body="Tìm xe để tạo đơn đầu tiên." action={<Link to="/tim-xe" className="btn btn--primary btn--md">Tìm xe</Link>} />
    );
  }

  const section = (title: string, items: Order[]) =>
    items.length === 0 ? null : (
      <section className="stack" aria-label={title}>
        <h2 className="text-h2" style={{ margin: 0 }}>{title}</h2>
        <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((o) => (
            <OrderCard key={o.id} order={o} modelName={modelName(o.vehicleModelId)} branchName={branchName(o.pickupBranchId)} onCancel={setCancelId} />
          ))}
        </ul>
      </section>
    );

  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Đơn của tôi</h1>
      {section('Đang hiệu lực', active)}
      {section('Đã kết thúc', finished)}
      {list.hasNextPage ? (
        <div><Button kind="secondary" loading={list.isFetchingNextPage} loadingLabel="Đang tải..." onClick={() => void list.fetchNextPage()}>Xem thêm</Button></div>
      ) : null}
      {cancelId && cancelOrder.isSuccess ? <CancelOrderDialog orderId={cancelId} etag={cancelOrder.data} onClose={() => setCancelId(null)} /> : null}
    </div>
  );
}
