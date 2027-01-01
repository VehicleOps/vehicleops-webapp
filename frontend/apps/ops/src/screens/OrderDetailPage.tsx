import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney } from '@vehicleops/domain';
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

  const quote = useQuery({
    queryKey: ['orders', id, 'cancellation-quote'],
    enabled: cancelling && query.data?.order.rentalFeeDue !== undefined,
    queryFn: async () => (await internalApi.get<{ rentalRefund: number; refundAmount: number; forfeitAmount: number; cancellable: boolean }>('/rental-orders/' + id + '/cancellation-quote')).data,
  });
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
      <div className="ops-split">
      <div className="stack">
      {order.status === 'OVERDUE' ? <Banner tone="attention">Quá hạn trả xe, trễ khoảng {lateHours} giờ so với {formatDateTime(order.returnAt)}.</Banner> : null}
      {order.status === 'NO_SHOW' ? <Banner tone="info">Khách không đến nhận xe trong thời gian chờ. Đơn chỉ xem.</Banner> : null}
      <OrderSummary order={order} showRisk />
      {order.pendingRentalRefund ? <Banner tone="waiting" action={<Link className="link" to={`/don/${id}/thu-tien?muc=hoan-tien-thue`}>Hoàn tiền thuê</Link>}>Chờ hoàn tiền thuê tại quầy · {formatMoney(order.pendingRentalRefund)}</Banner> : null}
      <RefundPanel orderId={id} pendingCashRefund={order.pendingCashRefund} />
      {order.rentalFeeDue === undefined ? <p style={{ margin: 0 }}><Link to={`/don/${id}/dong-thoi-gian`} className="link">Dòng thời gian</Link></p> : null}

      </div>
      <div className="ops-split__aside">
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
        {['OPERATIONALLY_CLOSED', 'SETTLED'].includes(order.status) ? (
          <BottomActionBar>
            <Link to={`/don/${id}/quyet-toan`} className="btn btn--primary btn--lg">Xem quyết toán</Link>
          </BottomActionBar>
        ) : null}
      </div>
      </div>

      {cancelling ? (
        <ConfirmDialog title="Hủy đơn?" kind="danger" confirmLabel="Hủy đơn" pending={cancel.isPending} onConfirm={() => {
          if (!online || (order.rentalFeeDue !== undefined && (!quote.data?.cancellable || quote.isFetching || quote.isError))) return;
          if (!reason.trim() || reason.trim().length >= 3) cancel.mutate(undefined, { onSettled: () => setCancelling(false) });
        }} onCancel={() => setCancelling(false)}>
          <div className="stack" style={{ gap: 'var(--space-2)' }}>
            <p style={{ margin: 0 }}>Đơn {order.id} sẽ bị hủy; tiền cọc xử lý theo chính sách hủy hiện hành.</p>
            {quote.isLoading ? <SkeletonList rows={2} /> : null}
            <ErrorBanner error={quote.error} onRetry={() => void quote.refetch()} />
            {quote.data ? <dl className="kv">
              <dt>Hoàn tiền thuê</dt><dd>{formatMoney(quote.data.rentalRefund)}</dd>
              <dt>Hoàn cọc</dt><dd>{formatMoney(quote.data.refundAmount)}</dd>
              <dt>Mất cọc</dt><dd>{formatMoney(quote.data.forfeitAmount)}</dd>
            </dl> : null}
            {quote.data && !quote.data.cancellable ? <Banner tone="attention">Đơn không còn hủy được.</Banner> : null}
            <TextArea maxLength={300} error={reason.trim() && reason.trim().length < 3 ? 'Nhập ít nhất 3 ký tự.' : undefined} label="Lý do (không bắt buộc)" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
