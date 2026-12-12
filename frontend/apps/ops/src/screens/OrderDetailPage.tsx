import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDateTime } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, ConfirmDialog, SkeletonList, TextArea } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { StaleNotice } from '../StaleNotice';
import { useNow, useOnlineNow } from '../lib';
import { OrderSummary } from '../orderUi';
import { useOrder } from '../queries';
import { RefundPanel } from './RefundPanel';

/** TN-04 Chi tiết đơn thuê: a đã xác nhận, b quá hạn, c đang thuê, d vừa được cập nhật (412), e khách không đến. */
export function OrderDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useOrder(id);
  const now = useNow();
  const online = useOnlineNow();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');

  const cancel = useMutation({
    mutationFn: () => internalApi.post(`/rental-orders/${id}/cancel`, { ...(query.data?.etag && { ifMatch: query.data.etag }), body: { reason: reason.trim() || undefined } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orders', id] });
      await queryClient.invalidateQueries({ queryKey: ['work-queue'] });
      navigate('/viec-hom-nay');
    },
  });
  const reload = () => { cancel.reset(); void queryClient.invalidateQueries({ queryKey: ['orders', id] }); };

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const { order } = query.data;
  const canCancel = order.allowedActions.includes('cancel');
  const lateHours = order.status === 'OVERDUE' ? Math.max(1, Math.ceil((now - new Date(order.returnAt).getTime()) / 3_600_000)) : 0;

  return (
    <div className="stack">
      <StaleNotice updatedAt={query.dataUpdatedAt} />
      <ErrorBanner error={cancel.error} onReload={reload} />
      {order.status === 'OVERDUE' ? <Banner tone="attention">Quá hạn trả xe, trễ khoảng {lateHours} giờ so với {formatDateTime(order.returnAt)}.</Banner> : null}
      {order.status === 'NO_SHOW' ? <Banner tone="info">Khách không đến nhận xe trong thời gian chờ. Đơn chỉ xem.</Banner> : null}
      <OrderSummary order={order} showRisk />
      <RefundPanel orderId={id} />
      <p style={{ margin: 0 }}><Link to={`/don/${id}/dong-thoi-gian`} className="link">Dòng thời gian</Link></p>

      {order.status === 'CONFIRMED' ? (
        <BottomActionBar>
          {canCancel ? <Button kind="secondary" disabled={!online} onClick={() => setCancelling(true)}>{online ? 'Hủy đơn' : 'Hủy đơn (cần mạng)'}</Button> : null}
          <Link to={`/don/${id}/giao-xe/kiem-tra`} className="btn btn--primary btn--lg">Bắt đầu giao xe</Link>
        </BottomActionBar>
      ) : null}

      {order.allowedActions.includes('return') ? (
        <BottomActionBar>
          {order.allowedActions.includes('extend') ? <Link to={`/don/${id}/gia-han`} className="btn btn--secondary btn--lg">Gia hạn hộ</Link> : null}
          <Link to={`/don/${id}/nhan-lai`} className="btn btn--primary btn--lg">Nhận lại xe</Link>
        </BottomActionBar>
      ) : null}
      {order.status === 'RETURNED' ? (
        <BottomActionBar>
          <Link to={`/don/${id}/nhan-lai`} className="btn btn--primary btn--lg">Tiếp tục lập biên bản nhận lại</Link>
        </BottomActionBar>
      ) : null}
      {order.status === 'OPERATIONALLY_CLOSED' ? (
        <BottomActionBar>
          <Link to={`/don/${id}/quyet-toan`} className="btn btn--primary btn--lg">Xem quyết toán</Link>
        </BottomActionBar>
      ) : null}

      {cancelling ? (
        <ConfirmDialog title="Hủy đơn?" kind="danger" confirmLabel="Hủy đơn" pending={cancel.isPending} onConfirm={() => cancel.mutate(undefined, { onSettled: () => setCancelling(false) })} onCancel={() => setCancelling(false)}>
          <div className="stack" style={{ gap: 'var(--space-2)' }}>
            <p style={{ margin: 0 }}>Đơn {order.id} sẽ bị hủy; tiền cọc xử lý theo chính sách hủy hiện hành.</p>
            <TextArea label="Lý do (không bắt buộc)" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
