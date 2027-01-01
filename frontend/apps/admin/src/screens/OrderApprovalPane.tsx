import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatRiskPercent, rentalModel, type RentalModelResponse, formatDateTime, formatMoney, statusPresentation } from '@vehicleops/domain';
import { internalApi, isDemoApi } from '@vehicleops/internal-auth';
import { AiPanel, Banner, BottomActionBar, Button, ConfirmDialog, SkeletonList, StatusBadge, TextArea } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useBranches, useOnlineNow, useRequestOutcome } from '../lib';
import type { ListResponse, Order, RentalHistory } from '../types';

const FACTOR_LABEL: Record<string, string> = {
  LATE_RETURNS: 'Số lần trả xe trễ',
  INCIDENTS: 'Số sự cố',
  CANCELLATIONS: 'Số lần hủy hoặc không đến nhận',
  OUTSTANDING_DEBT: 'Công nợ chưa thanh toán',
};

/**
 * QT-02 Xét duyệt đơn chờ duyệt. Hiện khối AI (tỷ lệ rủi ro, yếu tố, nguồn) và lịch sử thuê của khách.
 * Duyệt là tác vụ bất đồng bộ (202) vì phải kiểm lại xe trống; hết xe thì chặn duyệt (QT-02b).
 */
export function OrderApprovalPane({ orderId, nextTo }: { orderId: string; nextTo: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const branches = useBranches();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('Vui lòng chọn khung giờ hoặc mẫu xe khác.');
  const [requestId, setRequestId] = useState<string | null>(null);

  const order = useQuery({
    queryKey: ['rental-orders', orderId],
    queryFn: async () => {
      const r = await internalApi.get<Order>(`/rental-orders/${orderId}`);
      return { order: r.data, etag: r.etag };
    },
  });
  const customerId = order.data?.order.customerId;
  const history = useQuery({
    queryKey: ['customers', customerId, 'rental-history'],
    enabled: Boolean(customerId),
    queryFn: async () => (await internalApi.get<RentalHistory>(`/customers/${customerId}/rental-history`)).data,
  });
  const models = useQuery({
    queryKey: ['vehicle-models', 'approval'],
    queryFn: async () => (await internalApi.get<ListResponse<RentalModelResponse>>('/vehicle-models', { anonymous: true })).data.items.map(rentalModel),
  });
  const { outcome, done, exhausted } = useRequestOutcome(requestId);

  const finish = async () => {
    await queryClient.invalidateQueries({ queryKey: ['decision-inbox'] });
    await queryClient.invalidateQueries({ queryKey: ['rental-orders'] });
    navigate(nextTo);
  };
  const approve = useMutation({
    mutationFn: async () => (await internalApi.post<{ requestId: string }>(`/rental-orders/${orderId}/approve`, { ...(order.data?.etag && { ifMatch: order.data.etag }), body: {} })).data,
    onSuccess: (d) => setRequestId(d.requestId),
  });
  const reject = useMutation({
    mutationFn: () => internalApi.post(`/rental-orders/${orderId}/reject`, { ...(order.data?.etag && { ifMatch: order.data.etag }), body: { reason: reason.trim(), ...(order.data?.order.rentalFeeDue === undefined && { customerMessage: message.trim() }) } }),
    onSuccess: finish,
  });
  const approved = done && outcome?.status === 'SUCCEEDED';
  const soldOut = done && outcome?.status === 'REJECTED' && outcome.reason === 'NO_VEHICLE_AVAILABLE';

  if (order.isPending) return <SkeletonList rows={4} />;
  if (order.isError) return <ErrorBanner error={order.error} onReload={() => void order.refetch()} onRetry={() => void order.refetch()} />;
  const o = order.data.order;
  const model = models.data?.find((m) => m.id === o.vehicleModelId);
  const branch = branches.data?.find((b) => b.id === o.pickupBranchId)?.name ?? o.pickupBranchId;
  const st = statusPresentation('RentalOrder', o.status);
  const risk = history.data?.riskAssessment;
  const reasonErrors = fieldErrorsOf(reject.error);
  const busy = approve.isPending || (Boolean(requestId) && !done && !exhausted);
  const canAct = o.allowedActions.includes('approve') && !approved;

  return (
    <div className="inbox__detail">
      <section className="card stack" aria-label="Thông tin đơn">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="text-h2" style={{ margin: 0 }}>Đơn {o.id}</h2>
          <StatusBadge tone={st.tone} label={st.label} />
        </div>
        <dl className="kv kv--facts">
          <div><dt>Khách</dt><dd>{history.data?.customer.fullName ?? o.customerId}</dd></div>
          <div><dt>Mẫu xe</dt><dd>{model?.name ?? o.vehicleModelId}</dd></div>
          <div><dt>Chi nhánh nhận</dt><dd>{branch}</dd></div>
          <div><dt>Nhận xe</dt><dd>{formatDateTime(o.pickupAt)}</dd></div>
          <div><dt>Trả xe</dt><dd>{formatDateTime(o.returnAt)}</dd></div>
          {o.priceSnapshot ? <>
          <div><dt>Tiền thuê</dt><dd>{formatMoney(o.priceSnapshot.rentalAmount)}</dd></div>
          <div><dt>Tiền cọc</dt><dd>{formatMoney(o.priceSnapshot.depositAmount)}</dd></div>
          </> : <><div><dt>Giá thuê</dt><dd>Chưa chốt giá</dd></div></>}
          {o.pendingRentalRefund ? <><div><dt>Chờ hoàn tiền thuê tại quầy</dt><dd>{formatMoney(o.pendingRentalRefund)}</dd></div></> : null}
          <div><dt>Kênh đặt</dt><dd>{o.channel === 'ONLINE' ? 'Trực tuyến' : 'Tại quầy'}</dd></div>
        </dl>
      </section>

      {risk?.score != null ? (
        <AiPanel label="Tỷ lệ rủi ro của khách">
          <p className="text-num" style={{ margin: 0 }} aria-label={`Tỷ lệ rủi ro ${formatRiskPercent(risk.score, isDemoApi())}`}>{formatRiskPercent(risk.score, isDemoApi())}</p>
          <p className="text-small" style={{ margin: 0 }}>Ngưỡng chuyển sang chờ duyệt: {formatRiskPercent(risk.threshold, isDemoApi())}. Điểm được tính theo thang Bonus-Malus từ lịch sử thuê của khách.</p>
          <ul className="plain-list">
            {risk.factors?.map((f) => (
              <li key={f.code}>{FACTOR_LABEL[f.code] ?? 'Yếu tố khác'}: {f.amount !== undefined ? formatMoney(f.amount) : f.count}</li>
            ))}
          </ul>
        </AiPanel>
      ) : null}

      {history.data ? (
        <section className="card stack" aria-label="Lịch sử thuê">
          <h3 className="text-title" style={{ margin: 0 }}>Lịch sử thuê của khách</h3>
          <p className="text-small text-muted" style={{ margin: 0 }}>
            {history.data.summary.totalOrders} đơn, {history.data.summary.completedOrders} hoàn tất, {history.data.summary.lateReturns} lần trả trễ, {history.data.summary.cancelledOrders} lần hủy hoặc không đến, {history.data.summary.incidents} sự cố.
          </p>
          <ul className="plain-list">
            {history.data.items.slice(0, 5).map((h) => {
              const p = statusPresentation('RentalOrder', h.status);
              return <li key={h.rentalOrderId}>{h.rentalOrderId} · {formatDateTime(h.pickupAt)} · <StatusBadge tone={p.tone} label={p.label} /></li>;
            })}
          </ul>
        </section>
      ) : null}

      {soldOut ? <Banner tone="attention">Mẫu xe đã hết xe trống trong khung giờ này nên chưa duyệt được. Bạn có thể từ chối đơn và gợi ý khách chọn mẫu khác.</Banner> : null}
      {approved ? <Banner tone="good" action={<Button kind="secondary" onClick={() => void finish()}>Tiếp tục</Button>}>Đã duyệt đơn. Khách có thể ký hợp đồng và đặt cọc.</Banner> : null}
      {exhausted ? <Banner tone="info">Hệ thống đang bận, kiểm tra lại kết quả sau ít phút.</Banner> : null}
      {outcome?.status === 'REJECTED' && !soldOut ? <Banner tone="attention">Đơn không còn ở trạng thái chờ duyệt.</Banner> : null}
      <ErrorBanner error={approve.error} onReload={() => void order.refetch()} onRetry={() => approve.mutate()} />

      <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button kind="danger" disabled={!canAct || !online || busy} onClick={() => setRejecting(true)}>Từ chối</Button>
        <Button size="lg" disabled={!canAct || !online || soldOut} loading={busy} loadingLabel="Đang kiểm tra xe trống..." onClick={() => approve.mutate()}>Duyệt đơn</Button>
      </BottomActionBar>

      {rejecting ? (
        <ConfirmDialog title="Từ chối đơn?" confirmLabel="Từ chối đơn" kind="danger" pending={reject.isPending}
          onConfirm={() => (reason.trim().length >= (o.rentalFeeDue === undefined ? 3 : 5) && online ? reject.mutate() : undefined)} onCancel={() => setRejecting(false)}>
          <div className="stack">
            <TextArea maxLength={300} label="Lý do từ chối" required value={reason} onChange={(e) => setReason(e.target.value)} hint={o.rentalFeeDue === undefined ? "Lý do nội bộ, ít nhất 3 ký tự" : "Nhập ít nhất 5 ký tự"} error={reasonErrors.reason} />
            {o.rentalFeeDue === undefined ? <TextArea label="Nội dung gửi khách" value={message} onChange={(e) => setMessage(e.target.value)} hint="Nói trung tính, không nêu lý do về rủi ro" /> : null}
            <ErrorBanner error={reject.error} onReload={() => void order.refetch()} />
          </div>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
