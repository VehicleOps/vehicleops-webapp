import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { formatDateTime, formatMoney, formatRates, formatRentalDuration, guardMessage } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, SkeletonList, TextInput } from '@vehicleops/ui';
import { ApiError } from '@vehicleops/api-client';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { toApiIso, useOnlineNow, useReservationOutcome } from '../lib';
import { useOrder } from '../queries';

interface ExtensionQuote { extraDays: number; extraHours?: number; dailyRate: number; hourlyRate?: number; extensionAmount: number }

function Outcome({ requestId, orderId, onRetry }: { requestId: string; orderId: string; onRetry: () => void }) {
  const { query, done, exhausted } = useReservationOutcome(requestId);
  const d = query.data;
  const back = <Link to={`/don/${orderId}`} className="btn btn--primary btn--lg">Về chi tiết đơn</Link>;
  if (!d || !done) return exhausted ? <Banner tone="warning">Hệ thống đang bận. Kiểm tra lại đơn sau ít phút.</Banner> : <Banner tone="waiting">Đang xử lý yêu cầu gia hạn...</Banner>;
  if (d.status === 'SUCCEEDED') return <><Banner tone="good">Gia hạn thành công{d.newReturnAt ? `. Giờ trả mới: ${formatDateTime(d.newReturnAt)}` : ''}.</Banner><BottomActionBar>{back}</BottomActionBar></>;
  if (d.reason === 'SCHEDULE_CONFLICT') {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={onRetry}>Chọn giờ khác</Button>}>{d.maxReturnAt ? `Xe đã có đơn kế tiếp. Giờ trả muộn nhất có thể gia hạn là ${formatDateTime(d.maxReturnAt)}.` : 'Xe đã có đơn kế tiếp nên không gia hạn thêm được.'}</Banner>;
  }
  if (d.reason === 'VEHICLE_DOCUMENT_EXPIRES') return <Banner tone="attention">Xe không đủ điều kiện gia hạn đến thời điểm này vì giấy tờ xe hết hạn trước đó.</Banner>;
  return <Banner tone="attention">Đơn không còn gia hạn được.</Banner>;
}

/** TN-05 Gia hạn đơn hộ: như KH-12 nhưng do NVVH thay khách; gửi Idempotency-Key, theo dõi qua tác vụ nền. Cần mạng. */
export function ExtendOrderPage() {
  const { id = '' } = useParams();
  const online = useOnlineNow();
  const orderQuery = useOrder(id);
  const [returnAt, setReturnAt] = useState('');
  const [requestId, setRequestId] = useState<string | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);
  const send = useMutation({
    mutationFn: () => internalApi.post<{ requestId: string }>(`/rental-orders/${id}/extend`, { idempotencyKey: key, body: { returnAt: toApiIso(returnAt) } }),
    onSuccess: (res) => setRequestId(res.data.requestId),
  });
  const currentOrder = orderQuery.data?.order;
  const invalid = Boolean(returnAt && currentOrder && Date.parse(toApiIso(returnAt)) <= Date.parse(currentOrder.returnAt));
  const quote = useQuery({
    queryKey: ['extension-quote', id, returnAt],
    enabled: Boolean(returnAt && !invalid && !requestId && !send.isPending && orderQuery.isSuccess && currentOrder?.allowedActions.includes('extend')),
    gcTime: 0,
    retry: false,
    queryFn: async () => (await internalApi.post<ExtensionQuote>('/rental-orders/quote', { body: { rentalOrderId: id, returnAt: toApiIso(returnAt) } })).data,
  });

  if (orderQuery.isPending) return <SkeletonList rows={3} />;
  if (orderQuery.isError) return <ErrorBanner error={orderQuery.error} onRetry={() => void orderQuery.refetch()} />;
  const { order } = orderQuery.data;
  const back = <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>;
  if (order.status === 'OVERDUE') return <div className="stack">{back}<Banner tone="attention">Đơn đã quá hạn nên không gia hạn được. Hãy nhận lại xe.</Banner></div>;
  if (!order.allowedActions.includes('extend')) return <div className="stack">{back}<Banner tone="info">Đơn này hiện không gia hạn được.</Banner></div>;
  if (requestId) return <div className="stack">{back}<h1 className="text-h1" style={{ margin: 0 }}>Gia hạn hộ</h1><Outcome requestId={requestId} orderId={id} onRetry={() => { setRequestId(null); setReturnAt(''); setKey(newIdempotencyKey()); }} /></div>;

  const codes = send.error instanceof ApiError ? send.error.fieldErrors.map((e) => e.code).filter((c): c is string => Boolean(c)) : [];
  return (
    <div className="stack">
      {back}
      <h1 className="text-h1" style={{ margin: 0 }}>Gia hạn hộ</h1>
      {!online ? <Banner tone="warning">Cần kết nối mạng để gia hạn.</Banner> : null}
      <ErrorBanner error={send.error && Object.keys(fieldErrorsOf(send.error)).length === 0 ? send.error : null} onRetry={() => send.mutate()} />
      {codes.includes('ORDER_OVERDUE') ? <Banner tone="attention">{guardMessage('ORDER_OVERDUE')}</Banner> : null}
      <section className="card stack">
        <dl className="kv"><dt>Giờ trả hiện tại</dt><dd>{formatDateTime(order.returnAt)}</dd></dl>
        <TextInput label="Giờ trả mới" type="datetime-local" value={returnAt} onChange={(e) => { setReturnAt(e.target.value); setKey(newIdempotencyKey()); }} error={invalid ? 'Giờ trả mới phải sau giờ trả hiện tại.' : fieldErrorsOf(send.error).returnAt} />
      </section>
      {quote.isSuccess && !invalid ? (
        <section className="card stack" aria-label="Báo giá gia hạn">
          <h2 className="text-title" style={{ margin: 0 }}>Phần gia hạn</h2>
          <dl className="kv"><dt>Thời gian thêm</dt><dd>{formatRentalDuration(quote.data.extraDays, quote.data.extraHours)}</dd><dt>Đơn giá</dt><dd>{formatRates(quote.data.dailyRate, quote.data.hourlyRate)}</dd><dt>Phí gia hạn</dt><dd><strong>{formatMoney(quote.data.extensionAmount)}</strong></dd></dl>
        </section>
      ) : null}
      <BottomActionBar>
        <Button size="lg" disabled={!returnAt || invalid || !quote.isSuccess || !online} loading={send.isPending} loadingLabel="Đang gửi..." onClick={() => send.mutate()}>Gửi yêu cầu gia hạn</Button>
      </BottomActionBar>
    </div>
  );
}
