import { TermsText } from '../TermsText';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Hourglass, TimerOff, CircleX } from 'lucide-react';
import { ApiError, newIdempotencyKey } from '@vehicleops/api-client';
import { describeProblem, formatDateTime, formatMoney, guardLabel } from '@vehicleops/domain';
import { Banner, BottomActionBar, Button, Checkbox, EmptyState, SkeletonList } from '@vehicleops/ui';
import { api, isDemoApi } from '../api/client';
import type { Contract, CreatedPayment, Order, Payment } from '../api/types';
import { cancelledForExpiredHold, formatClock, guardCodes, isConnectionProblem, usePolling, useSecondsUntil } from '../lib';
import { useOrder } from '../queries';
import { useSession } from '../session/SessionProvider';
import { PolicyTerms } from '../PolicyTerms';
import { CancelOrderDialog } from './CancelOrderDialog';

const MAX_PAYMENT_POLLS = 10;

/** KH-08d đến KH-08g: trang quay về từ VNPay chỉ thăm dò kết quả; kết quả thật do IPN quyết định (Mục 11.5). */
function PaymentOutcome({ paymentId, order, onRetry }: { paymentId: string; order: Order; onRetry: () => void }) {
  const { query, done, exhausted } = usePolling<Payment>({
    queryKey: ['payments', paymentId],
    fetcher: async () => (await api.get<Payment>(`/payments/${paymentId}`)).data,
    isDone: (d) => d.status !== 'PENDING',
    maxPolls: MAX_PAYMENT_POLLS,
    intervalMs: 1500,
  });

  if (query.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }
  const payment = query.data;
  if (!payment || !done) {
    if (exhausted) {
      // KH-08g: IPN chưa về, không báo thất bại.
      return (
        <EmptyState
          icon={Hourglass}
          title="Đang đối soát thanh toán"
          body="Chúng tôi chưa nhận được kết quả từ cổng thanh toán. Hãy kiểm tra lại trong Đơn của tôi sau ít phút."
          action={<Link to="/don" className="btn btn--primary btn--md">Về Đơn của tôi</Link>}
        />
      );
    }
    return <EmptyState icon={Hourglass} title="Đang chờ kết quả thanh toán" body="Vui lòng chờ trong giây lát." />;
  }
  if (payment.status === 'SUCCEEDED') {
    return (
      <EmptyState
        icon={CircleCheck}
        title="Đặt cọc thành công"
        body={`Đã giữ cọc ${formatMoney(payment.amount)}. Chỗ của bạn được giữ chắc chắn.`}
        action={<Link to="/don" className="btn btn--primary btn--md">Về Đơn của tôi</Link>}
      />
    );
  }
  if (payment.status === 'FAILED') {
    return (
      <EmptyState
        icon={CircleX}
        title="Thanh toán chưa thành công"
        body="Khoản cọc chưa được ghi nhận. Bạn có thể thử thanh toán lại khi giữ chỗ còn hiệu lực."
        action={
          <div className="row">
            <Button onClick={onRetry}>Thanh toán lại</Button>
            <Link to="/don" className="btn btn--secondary btn--md">Về Đơn của tôi</Link>
          </div>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={TimerOff}
      title="Hết thời hạn giữ chỗ"
      body={payment.status === 'REFUNDING' || order.status === 'CANCELLED' ? 'Đơn đã tự hủy do quá thời hạn giữ chỗ. Nếu tiền đã bị trừ, khoản này sẽ được hoàn lại.' : 'Chỗ của bạn không còn được giữ.'}
      action={<Link to="/tim-xe" className="btn btn--primary btn--md">Tìm xe</Link>}
    />
  );
}

/** KH-08 Hợp đồng và đặt cọc (a đến h). */
export function ContractPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const paymentId = params.get('paymentId');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { state } = useSession();
  const orderQuery = useOrder(id);
  const contract = useQuery({
    queryKey: ['orders', id, 'contract'],
    queryFn: async () => (await api.get<Contract>(`/rental-orders/${id}/contract`)).data,
  });
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState<'accept' | 'pay' | null>(null);
  const [banner, setBanner] = useState<{ tone: 'attention' | 'warning'; text: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  // Một khoá cho một lần thanh toán; tạo lại khi thanh toán thất bại và khách chủ động thử lại.
  const [payKey, setPayKey] = useState(newIdempotencyKey);
  const holdLeft = useSecondsUntil(orderQuery.data?.order.holdExpiresAt ?? null);

  if (orderQuery.isPending || contract.isPending) return <SkeletonList rows={4} />;
  if (orderQuery.isError || contract.isError || state.status !== 'authenticated') {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => { void orderQuery.refetch(); void contract.refetch(); }}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }

  const { order, etag } = orderQuery.data;
  if (!order.priceSnapshot) return <Banner tone="waiting">Đơn chưa chốt giá thuê.</Banner>;
  const { user } = state;

  const onlinePayment = isDemoApi() && order.rentalFeeDue === undefined;
  if (onlinePayment && paymentId) {
    return <PaymentOutcome paymentId={paymentId} order={order} onRetry={() => { setPayKey(newIdempotencyKey()); navigate(`/don/${id}/hop-dong`, { replace: true }); }} />;
  }

  const holdExpired = cancelledForExpiredHold(order) ||
    (order.status === 'CONFIRMED' && holdLeft !== null && holdLeft <= 0 && order.deposit?.status === 'PENDING');
  if (holdExpired) {
    return (
      <EmptyState icon={TimerOff} title="Hết thời hạn giữ chỗ" body="Đơn đã hết thời hạn giữ chỗ và không thể đặt cọc nữa." action={<Link to="/tim-xe" className="btn btn--primary btn--md">Tìm xe</Link>} />
    );
  }
  if (order.deposit?.status === 'HELD' || order.status !== 'CONFIRMED') {
    return (
      <EmptyState icon={CircleCheck} title="Đơn đã được xử lý" body="Đơn này không còn ở bước ký hợp đồng và đặt cọc." action={<Link to={`/don/${id}`} className="btn btn--primary btn--md">Xem chi tiết đơn</Link>} />
    );
  }

  const profileMissing = !user.phone || !user.email;
  const accepted = order.contractAccepted;

  function failure(e: unknown) {
    if (isConnectionProblem(e)) setBanner({ tone: 'warning', text: 'Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.' });
    else if (e instanceof ApiError) {
      const codes = guardCodes(e);
      const text = codes.length > 0 ? codes.map(guardLabel).join(', ') : describeProblem({ status: e.status, ...(e.code && { code: e.code }) }).message;
      setBanner({ tone: 'attention', text });
      if (e.status === 412 || e.status === 409) void queryClient.invalidateQueries({ queryKey: ['orders', id] });
    } else throw e;
  }

  async function accept() {
    setBanner(null);
    setPending('accept');
    try {
      await api.post(`/rental-orders/${id}/contract/accept`, { ...(etag && { ifMatch: etag }), body: {} });
      await queryClient.invalidateQueries({ queryKey: ['orders', id] });
    } catch (e) {
      failure(e);
    } finally {
      setPending(null);
    }
  }

  async function pay() {
    setBanner(null);
    setPending('pay');
    try {
      const res = await api.post<CreatedPayment>('/payments', {
        idempotencyKey: payKey,
        body: { rentalOrderId: id, purpose: 'DEPOSIT', returnUrl: `${window.location.origin}/don/${id}/hop-dong` },
      });
      // KH-08c: chuyển sang cổng thanh toán; giữ nút ở trạng thái đang xử lý cho tới khi trang đổi.
      window.location.assign(res.data.paymentUrl);
    } catch (e) {
      failure(e);
      setPending(null);
    }
  }

  return (
    <div className="stack">
      <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Hợp đồng và đặt cọc</h1>
      <div className="stepper" aria-label="Các bước">
        <span className={accepted ? 'stepper__step' : 'stepper__step stepper__step--current'}>1. Hợp đồng</span>
        <span className={accepted ? 'stepper__step stepper__step--current' : 'stepper__step'}>2. Đặt cọc</span>
      </div>
      {!onlinePayment ? <Banner tone="info">VNPay chưa khả dụng. Vui lòng đặt cọc bằng tiền mặt tại quầy trước khi hết hạn giữ chỗ.</Banner> : null}
      {holdLeft !== null ? <Banner tone="warning">Giữ chỗ còn {formatClock(holdLeft)}</Banner> : null}
      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}
      {profileMissing ? (
        <Banner tone="attention" action={<Link to="/tai-khoan/sua" state={{ fromContract: true }} className="btn btn--secondary btn--md">Sửa thông tin</Link>}>
          Thiếu thông tin bên thuê bắt buộc. Hãy bổ sung trước khi đồng ý hợp đồng.
        </Banner>
      ) : null}
      <div className="split-main">
        <section className="card stack" aria-label="Hợp đồng">
          <h2 className="text-title" style={{ margin: 0 }}>Hợp đồng thuê xe</h2>
          <p className="text-small text-muted" style={{ margin: 0 }}>Phiên bản điều khoản {contract.data.termsVersion}</p>
          <div className="contract-scroll">
            {contract.data.sections.map((s) => (
              <p key={s} className="text-body-strong" style={{ margin: 0 }}>{s}</p>
            ))}
          </div>
          <TermsText version={contract.data.termsVersion} />
          <div className="deposit-box" role="group" aria-label="Điều kiện chính">
            <p className="text-body-strong" style={{ margin: 0 }}>Điều kiện chính</p>
            <dl className="kv">
              <dt>Tiền thuê</dt><dd>{formatMoney(order.priceSnapshot.rentalAmount)}</dd>
              <dt>Tiền cọc (hoàn lại)</dt><dd>{formatMoney(order.deposit?.amount ?? order.priceSnapshot.depositAmount)}</dd>
            </dl>
            <PolicyTerms />
          </div>
          <div className="row row--between">
            <span className="text-muted">Bên thuê: {user.displayName}</span>
            <Link to="/tai-khoan/sua" state={{ fromContract: true }} className="link">Sửa thông tin</Link>
          </div>
          <Checkbox checked={accepted || agreed} disabled={accepted} onChange={(e) => setAgreed(e.target.checked)} label="Tôi đã đọc và đồng ý với hợp đồng thuê xe." />
        </section>
        <section className="card stack split-main__aside" aria-label="Tóm tắt đơn và cọc">
          <h2 className="text-title" style={{ margin: 0 }}>Tóm tắt đơn</h2>
          <dl className="kv">
            <dt>Mã đơn</dt><dd>{order.id}</dd>
            <dt>Nhận xe</dt><dd>{formatDateTime(order.pickupAt)}</dd>
            <dt>Trả xe</dt><dd>{formatDateTime(order.returnAt)}</dd>
            <dt>Tiền thuê</dt><dd>{formatMoney(order.priceSnapshot.rentalAmount)}</dd>
            <dt className="text-body-strong">Tiền cọc</dt><dd className="text-body-strong">{formatMoney(order.deposit?.amount ?? order.priceSnapshot.depositAmount)}</dd>
            <dt>Thanh toán</dt><dd>{onlinePayment ? 'VNPay giả lập' : 'Tiền mặt tại quầy'}</dd>
          </dl>
          <div>
            {order.allowedActions.includes('cancel') ? <Button kind="ghost" onClick={() => setCancelling(true)}>Hủy đơn</Button> : null}
          </div>
        </section>
      </div>
      <BottomActionBar inline>
        <Button kind="secondary" size="lg" onClick={() => navigate(-1)}>Quay lại</Button>
        {accepted && !onlinePayment ? (
          <Button size="lg" onClick={() => navigate('/don/' + id)}>Xem đơn và đặt cọc tại quầy</Button>
        ) : accepted ? (
          <Button size="lg" loading={pending === 'pay'} loadingLabel="Đang chuyển sang VNPay..." onClick={() => void pay()}>Thanh toán qua VNPay</Button>
        ) : (
          <Button size="lg" disabled={!agreed || profileMissing} loading={pending === 'accept'} loadingLabel="Đang ghi nhận..." onClick={() => void accept()}>Đồng ý hợp đồng</Button>
        )}
      </BottomActionBar>
      {cancelling ? <CancelOrderDialog orderId={id} etag={etag} onClose={() => setCancelling(false)} /> : null}
    </div>
  );
}
