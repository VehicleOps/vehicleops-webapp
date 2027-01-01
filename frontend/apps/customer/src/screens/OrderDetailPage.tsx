import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, newIdempotencyKey } from '@vehicleops/api-client';
import { activeHoldback, depositPresentation, describeProblem, formatDateTime, formatMoney, formatRates, formatRentalDuration, incidentTypeLabel, statusPresentation } from '@vehicleops/domain';
import { Banner, Button, NotFoundPage, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { api, isDemoApi } from '../api/client';
import type { CreatedPayment, Incident, ListResponse, Payment, TimelineItem } from '../api/types';
import { cancelledForExpiredHold, canReportIncident, isConnectionProblem } from '../lib';
import { useBranches, useOrder, useVehicleModels } from '../queries';
import { CancelOrderDialog } from './CancelOrderDialog';
import { OrderProgress } from '../OrderSteps';
import { orderProgress } from '../orderProgress';
import { VehiclePhoto } from '../VehiclePhoto';

const ACTOR_LABEL: Record<string, string> = { YOU: 'Bạn', SYSTEM: 'Hệ thống', STAFF: 'Nhân viên' };

/** KH-08i: khách quay về từ VNPay sau khi trả công nợ; chỉ thăm dò kết quả. */
function DebtPaymentResult({ paymentId }: { paymentId: string }) {
  const query = useQuery({
    queryKey: ['payments', paymentId],
    gcTime: 0,
    queryFn: async () => (await api.get<Payment>(`/payments/${paymentId}`)).data,
    refetchInterval: (q) => (q.state.data && q.state.data.status !== 'PENDING') || q.state.dataUpdateCount >= 10 ? false : 1500,
  });
  const p = query.data;
  if (!p || p.status === 'PENDING') {
    return <Banner tone="waiting">Đang chờ kết quả thanh toán công nợ. Nếu chưa thấy cập nhật, hãy kiểm tra lại sau ít phút.</Banner>;
  }
  if (p.status === 'SUCCEEDED') return <Banner tone="good">Đã thanh toán {formatMoney(p.amount)} công nợ.</Banner>;
  return <Banner tone="attention">Thanh toán công nợ chưa thành công. Bạn có thể thử lại.</Banner>;
}

/** KH-10 Chi tiết đơn thuê: thời gian, xe, tiền và cọc, lịch sử. Hành động theo `allowedActions` do API trả. */
export function OrderDetailPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const paymentId = params.get('paymentId');
  const orderQuery = useOrder(id);
  const models = useVehicleModels();
  const branches = useBranches();
  const timeline = useQuery({
    queryKey: ['orders', id, 'timeline'],
    enabled: orderQuery.isSuccess,
    queryFn: async () => (await api.get<ListResponse<TimelineItem>>(`/rental-orders/${id}/timeline`)).data.items,
  });
  const incidents = useQuery({
    queryKey: ['incidents', 'list', id],
    queryFn: async () => (await api.get<ListResponse<Incident>>('/incidents', { query: { rentalOrderId: id } })).data.items,
  });
  const [cancelling, setCancelling] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [payKey] = useState(newIdempotencyKey);

  const payDebt = useMutation({
    mutationFn: async () =>
      (
        await api.post<CreatedPayment>('/payments', {
          idempotencyKey: payKey,
          body: { rentalOrderId: id, purpose: 'DEBT', returnUrl: `${window.location.origin}/don/${id}` },
        })
      ).data,
    onSuccess: (data) => window.location.assign(data.paymentUrl),
    onError: (e) => setPayError(isConnectionProblem(e) ? 'Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.' : e instanceof ApiError ? describeProblem({ status: e.status, ...(e.code && { code: e.code }) }).message : 'Chưa thanh toán được.'),
  });

  if (orderQuery.isPending) return <SkeletonList rows={5} />;
  if (orderQuery.isError) {
    if (orderQuery.error instanceof ApiError && (orderQuery.error.status === 404 || orderQuery.error.status === 403)) {
      return <NotFoundPage action={<Link to="/don" className="btn btn--primary btn--md">Về Đơn của tôi</Link>} />;
    }
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void orderQuery.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }

  const { order, etag } = orderQuery.data;
  const status = statusPresentation('RentalOrder', order.status);
  const deposit = order.deposit;
  const depositStatus = deposit ? depositPresentation(deposit, order.pendingCashRefund) : null;
  const model = models.data?.find((m) => m.id === order.vehicleModelId);
  const branch = (bid: string) => branches.data?.find((b) => b.id === bid)?.name ?? '';
  const debt = deposit && deposit.status === 'DEBT' ? deposit.debtAmount : 0;
  const onlinePayment = isDemoApi() && order.rentalFeeDue === undefined;
  const waitingDeposit = order.status === 'CONFIRMED' && deposit?.status === 'PENDING';
  const canCancel = order.allowedActions.includes('cancel');
  const step = orderProgress(order.status, deposit?.status);
  const orderIncidents = (incidents.data ?? []).filter((i) => i.rentalOrderId === order.id);

  return (
    <div className="stack">
      <Link to="/don" className="link">← Đơn của tôi</Link>
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Đơn {order.id}</h1>
        <StatusBadge tone={status.tone} label={status.label} />
      </div>
      {order.status === 'CONFIRMED' && order.rentalFeeDue === 0 && !canCancel ? <Banner tone="info">Để hủy đơn đã thu tiền thuê, vui lòng liên hệ quầy giao xe.</Banner> : null}
      {order.pendingCashRefund ? <Banner tone="waiting">Chờ hoàn cọc tại quầy · {formatMoney(order.pendingCashRefund)}</Banner> : null}
      {order.pendingRentalRefund ? <Banner tone="waiting">Chờ hoàn tiền thuê tại quầy · {formatMoney(order.pendingRentalRefund)}</Banner> : null}
      {cancelledForExpiredHold(order) ? (
        <Banner tone="info" action={<Link to="/tim-xe" className="btn btn--secondary btn--md">Tìm xe</Link>}>
          Đơn đã tự hủy vì hết thời hạn giữ chỗ mà chưa đặt cọc. Bạn không bị tính phí.
        </Banner>
      ) : null}
      {onlinePayment && paymentId ? <DebtPaymentResult paymentId={paymentId} /> : null}
      {debt > 0 && !onlinePayment ? <Banner tone="attention">Bạn còn nợ {formatMoney(debt)}. Vui lòng thanh toán tại quầy.</Banner> : debt > 0 ? (
        <Banner tone="attention" action={<Button loading={payDebt.isPending} loadingLabel="Đang chuyển sang VNPay..." onClick={() => { setPayError(null); payDebt.mutate(); }}>Thanh toán</Button>}>
          Bạn còn nợ {formatMoney(debt)} sau khi quyết toán đơn này.
        </Banner>
      ) : null}
      {payError ? <Banner tone="attention">{payError}</Banner> : null}

      <div className="split-main">
        <div className="stack">
          {step ? <OrderProgress current={step} /> : null}
          <section className="panel stack" aria-label="Thời gian">
            <h2 className="text-title" style={{ margin: 0 }}>Thời gian</h2>
            <dl className="kv">
              <dt>Nhận xe</dt><dd>{formatDateTime(order.pickupAt)} · {branch(order.pickupBranchId)}</dd>
              <dt>Trả xe</dt><dd>{formatDateTime(order.returnAt)} · {branch(order.returnBranchId)}</dd>
              {order.returnedAt ? (<><dt>Đã trả lúc</dt><dd>{formatDateTime(order.returnedAt)}</dd></>) : null}
            </dl>
          </section>
          <section className="panel stack" aria-label="Lịch sử">
            <h2 className="text-title" style={{ margin: 0 }}>Lịch sử</h2>
            {timeline.isPending ? <SkeletonList rows={2} /> : timeline.isError ? (
              <Banner tone="attention" action={<Button kind="secondary" onClick={() => void timeline.refetch()}>Tải lại lịch sử</Button>}>Chưa tải được lịch sử.</Banner>
            ) : timeline.data.length === 0 ? (
              <p className="text-muted" style={{ margin: 0 }}>Chưa có sự kiện nào.</p>
            ) : (
              <ol className="plain-list">
                {timeline.data.map((t, i) => (
                  <li key={`${t.at}-${i}`}>
                    {formatDateTime(t.at)} · {ACTOR_LABEL[t.actor] ?? 'Hệ thống'}: {t.label ?? 'Cập nhật đơn'}
                  </li>
                ))}
              </ol>
            )}
          </section>
          {orderIncidents.length > 0 ? (
            <section className="panel stack" aria-label="Sự cố">
              <h2 className="text-title" style={{ margin: 0 }}>Sự cố</h2>
              <ul className="plain-list">
                {orderIncidents.map((i) => (
                  <li key={i.id}><Link to={`/su-co/${i.id}`} className="link">{i.id} · {incidentTypeLabel(i.type)}</Link></li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
        <div className="stack">
          {/* Giữ chỗ đúng bằng khung ảnh khi danh sách mẫu xe chưa về, để các khối bên dưới không bị đẩy. */}
          {model ? <VehiclePhoto name={model.name} type={model.type} large /> : models.isPending ? <div className="photo photo--large" aria-hidden="true" /> : null}
          <section className="panel stack" aria-label="Xe">
            <h2 className="text-title" style={{ margin: 0 }}>Xe</h2>
            <dl className="kv">
              <dt>Mẫu xe</dt><dd>{model?.name ?? ''}</dd>
              {order.vehicle?.plate ? (<><dt>Biển số</dt><dd><span className="plate">{order.vehicle.plate}</span></dd></>) : null}
            </dl>
          </section>
          <section className="panel stack" aria-label="Thanh toán và cọc">
            <h2 className="text-title" style={{ margin: 0 }}>Thanh toán và cọc</h2>
            <dl className="kv">
              {order.priceSnapshot ? <>
              <dt>Đơn giá</dt><dd>{formatRates(order.priceSnapshot.dailyRate, order.priceSnapshot.hourlyRate)}</dd>
              <dt>Thời gian tính tiền</dt><dd>{formatRentalDuration(order.priceSnapshot.days, order.priceSnapshot.extraHours)}</dd>
              <dt>Tiền thuê</dt><dd>{formatMoney(order.priceSnapshot.rentalAmount)}</dd>
              {(order.priceSnapshot.oneWayFee ?? 0) > 0 ? <><dt>Phí trả khác chi nhánh</dt><dd>{formatMoney(order.priceSnapshot.oneWayFee!)}</dd></> : null}
              </> : <><dt>Giá thuê</dt><dd>Chưa chốt giá</dd></>}
              {order.extensionAmount ? (<><dt>Phí gia hạn</dt><dd>{formatMoney(order.extensionAmount)}</dd></>) : null}
              {order.lateFee > 0 ? (<><dt>Phí trả trễ</dt><dd>{formatMoney(order.lateFee)}</dd></>) : null}
              {deposit && depositStatus ? (
                <>
                  <dt>Tiền cọc</dt><dd>{formatMoney(deposit.amount)} <StatusBadge tone={depositStatus.tone} label={depositStatus.label} /></dd>
                  {activeHoldback(deposit) > 0 ? <><dt>Giữ cọc dự phòng</dt><dd>{formatMoney(deposit.holdbackAmount)}{deposit.awaitingIncident ? " · Đang chờ xử lý sự cố" : ""}</dd></> : null}
                  {deposit.status === 'REFUNDED' && order.pendingCashRefund !== undefined ? <><dt>Còn giữ dự phòng</dt><dd>{formatMoney(activeHoldback(deposit))}</dd><dt>Chờ chi tại quầy</dt><dd>{formatMoney(order.pendingCashRefund)}</dd></> : null}
                  {deposit.deductedAmount > 0 ? (<><dt>Đã khấu trừ</dt><dd>{formatMoney(deposit.deductedAmount)}</dd></>) : null}
                  {deposit.refundAmount > 0 ? (<><dt>{order.pendingCashRefund === undefined ? 'Được hoàn' : 'Đã hoàn cho bạn'}</dt><dd>{formatMoney(deposit.refundAmount)}</dd></>) : null}
                  {deposit.forfeitAmount > 0 ? (<><dt>Mất cọc</dt><dd>{formatMoney(deposit.forfeitAmount)}</dd></>) : null}
                </>
              ) : null}
            </dl>
          </section>
        </div>
      </div>

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {(order.pickupInspectionId ?? order.handoverInspectionId) ? <Link to={`/don/${order.id}/bien-ban`} className="btn btn--secondary btn--md">Xem biên bản</Link> : null}
        {order.allowedActions.includes('extend') ? <Link to={`/don/${order.id}/gia-han`} className="btn btn--secondary btn--md">Gia hạn</Link> : null}
        {canReportIncident(order.status) ? <Link to={`/don/${order.id}/su-co/moi`} className="btn btn--secondary btn--md">Báo sự cố</Link> : null}
        {order.allowedActions.includes('review') ? <Link to={`/don/${order.id}/danh-gia`} className="btn btn--secondary btn--md">Đánh giá</Link> : null}
        {canCancel ? <Button kind="danger" onClick={() => setCancelling(true)}>Hủy đơn</Button> : null}
        {waitingDeposit ? <Link to={`/don/${order.id}/hop-dong`} className="btn btn--primary btn--md">Ký và đặt cọc</Link> : null}
      </div>
      {cancelling ? <CancelOrderDialog orderId={order.id} etag={etag} onClose={() => setCancelling(false)} /> : null}
    </div>
  );
}
