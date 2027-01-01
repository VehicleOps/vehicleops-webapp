import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { describeProblem, formatDateTime, formatMoney, formatRates, formatRentalDuration, guardLabel } from '@vehicleops/domain';
import { Banner, BottomActionBar, Button, EmptyState, SkeletonList, TextInput } from '@vehicleops/ui';
import { CircleCheck } from 'lucide-react';
import { api } from '../api/client';
import type { ExtensionQuote, ExtensionResult } from '../api/types';
import { toApiIso, whenHint } from '../booking';
import { guardCodes, isConnectionProblem, usePolling } from '../lib';
import { useOrder } from '../queries';

/** Kết quả gia hạn theo dõi qua job (KH-12d, KH-12e, KH-12f). */
function Outcome({ requestId, onRetry }: { requestId: string; onRetry: () => void }) {
  const { query, done, exhausted } = usePolling<ExtensionResult>({
    queryKey: ['reservation-requests', requestId],
    fetcher: async () => (await api.get<ExtensionResult>(`/reservation-requests/${requestId}`)).data,
    isDone: (d) => d.status !== 'QUEUED' && d.status !== 'PROCESSING',
    maxPolls: 30,
    intervalMs: 1000,
  });
  const d = query.data;
  if (!d || !done) {
    return exhausted
      ? <Banner tone="warning">Hệ thống đang bận. Hãy kiểm tra lại đơn của bạn sau ít phút.</Banner>
      : <EmptyState title="Đang xử lý yêu cầu gia hạn" body="Vui lòng chờ trong giây lát." />;
  }
  if (d.status === 'SUCCEEDED') {
    return (
      <EmptyState
        icon={CircleCheck}
        title="Gia hạn thành công"
        body={d.newReturnAt ? `Giờ trả mới: ${formatDateTime(d.newReturnAt)}.` : undefined}
        action={<Link to="/don" className="btn btn--primary btn--md">Về Đơn của tôi</Link>}
      />
    );
  }
  if (d.reason === 'SCHEDULE_CONFLICT') {
    return (
      <div className="stack page-narrow">
        <Banner tone="warning" action={<Button kind="secondary" onClick={onRetry}>Chọn giờ khác</Button>}>
          {d.maxReturnAt
            ? `Xe đã có đơn kế tiếp. Giờ trả muộn nhất có thể gia hạn là ${formatDateTime(d.maxReturnAt)}.`
            : 'Xe đã có đơn kế tiếp nên không gia hạn thêm được.'}
        </Banner>
      </div>
    );
  }
  if (d.reason === 'VEHICLE_DOCUMENT_EXPIRES') {
    return <Banner tone="attention">Xe không đủ điều kiện gia hạn đến thời điểm này vì giấy tờ xe hết hạn trước đó. Hãy liên hệ chi nhánh.</Banner>;
  }
  return <Banner tone="attention">Đơn không còn gia hạn được. Hãy liên hệ chi nhánh để được hỗ trợ.</Banner>;
}

/** KH-12 Gia hạn đơn: chọn giờ trả mới, xem phần phí thêm do API báo, gửi yêu cầu. */
export function ExtendPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const orderQuery = useOrder(id);
  const [returnAt, setReturnAt] = useState('');
  const [requestId, setRequestId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'attention' | 'warning'; text: string } | null>(null);
  // Một khoá cho mỗi lần gửi; đổi giờ trả thì tạo khoá mới vì nội dung khác (Mục 11.3).
  const [key, setKey] = useState(newIdempotencyKey);

  const currentOrder = orderQuery.data?.order;
  const invalid = Boolean(returnAt && currentOrder && Date.parse(toApiIso(returnAt)) <= Date.parse(currentOrder.returnAt));
  const quote = useQuery({
    queryKey: ['extension-quote', id, returnAt],
    enabled: Boolean(returnAt && !invalid && !requestId && !pending && orderQuery.isSuccess && currentOrder?.allowedActions.includes('extend')),
    gcTime: 0,
    retry: false,
    queryFn: async () => (await api.post<ExtensionQuote>('/rental-orders/quote', { body: { rentalOrderId: id, returnAt: toApiIso(returnAt) } })).data,
  });

  if (orderQuery.isPending) return <SkeletonList rows={3} />;
  if (orderQuery.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void orderQuery.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }
  const { order } = orderQuery.data;

  if (order.status === 'OVERDUE') {
    // KH-12b: không gia hạn trực tuyến khi đã quá hạn.
    return (
      <div className="stack page-narrow">
        <Banner tone="attention">Đơn đã quá hạn nên không gia hạn trực tuyến được. Hãy liên hệ chi nhánh.</Banner>
        <div><Button kind="secondary" onClick={() => navigate('/don')}>Về Đơn của tôi</Button></div>
      </div>
    );
  }
  if (!order.allowedActions.includes('extend')) {
    return (
      <div className="stack page-narrow">
        <Banner tone="attention">Đơn này hiện không gia hạn được.</Banner>
        <div><Button kind="secondary" onClick={() => navigate('/don')}>Về Đơn của tôi</Button></div>
      </div>
    );
  }

  if (requestId) {
    return <Outcome requestId={requestId} onRetry={() => { setRequestId(null); setReturnAt(''); setKey(newIdempotencyKey()); }} />;
  }


  async function submit() {
    setBanner(null);
    setPending(true);
    try {
      const res = await api.post<{ requestId: string }>(`/rental-orders/${id}/extend`, { idempotencyKey: key, body: { returnAt: toApiIso(returnAt) } });
      setRequestId(res.data.requestId);
    } catch (e) {
      if (isConnectionProblem(e)) setBanner({ tone: 'warning', text: 'Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.' });
      else if (e instanceof ApiError) {
        const codes = guardCodes(e);
        setBanner({ tone: 'attention', text: codes.includes('ORDER_OVERDUE') ? 'Đơn đã quá hạn nên không gia hạn trực tuyến được.' : codes.length ? codes.map(guardLabel).join(', ') : describeProblem({ status: e.status, ...(e.code && { code: e.code }) }).message });
      } else throw e;
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="stack page-narrow">
      <Link to="/don" className="link">← Đơn của tôi</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Gia hạn đơn {order.id}</h1>
      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}
      <section className="card stack">
        <dl className="kv">
          <dt>Giờ trả hiện tại</dt><dd>{formatDateTime(order.returnAt)}</dd>
        </dl>
        <TextInput
          label="Giờ trả mới"
          type="datetime-local"
          hint={whenHint(returnAt)}
          value={returnAt}
          onChange={(e) => { setReturnAt(e.target.value); setKey(newIdempotencyKey()); }}
          error={invalid ? 'Giờ trả mới phải sau giờ trả hiện tại.' : undefined}
        />
      </section>
      {quote.isSuccess && !invalid ? (
        <section className="card stack" aria-label="Báo giá gia hạn">
          <h2 className="text-title" style={{ margin: 0 }}>Phần gia hạn</h2>
          <dl className="kv">
            <dt>Thời gian thêm</dt><dd>{formatRentalDuration(quote.data.extraDays, quote.data.extraHours)}</dd>
            <dt>Đơn giá</dt><dd>{formatRates(quote.data.dailyRate, quote.data.hourlyRate)}</dd>
            <dt className="text-body-strong">Phí gia hạn</dt><dd className="text-body-strong">{formatMoney(quote.data.extensionAmount)}</dd>
          </dl>
        </section>
      ) : null}
      {quote.isError && returnAt && !invalid ? <Banner tone="warning">Chưa lấy được báo giá gia hạn. Thử chọn lại giờ trả.</Banner> : null}
      <BottomActionBar>
        <Button kind="secondary" size="lg" onClick={() => navigate('/don')}>Hủy</Button>
        <Button size="lg" disabled={!returnAt || invalid || !quote.isSuccess} loading={pending} loadingLabel="Đang gửi..." onClick={() => void submit()}>
          Gửi yêu cầu gia hạn
        </Button>
      </BottomActionBar>
    </div>
  );
}
