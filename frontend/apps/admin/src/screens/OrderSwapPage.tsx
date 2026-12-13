import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney } from '@vehicleops/domain';
import { ApiError } from '@vehicleops/api-client';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, ConfirmDialog, SkeletonList, TextArea } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import type { OrderRow, SwapOptions } from '../types';

type Tab = 'SAME' | 'OTHER' | 'CANCEL';

/**
 * QT-14 Đổi xe hoặc hủy đơn phía cơ sở: a xe cùng mẫu, b mẫu cùng loại (kèm chênh giá), c hủy đơn (hoàn toàn bộ cọc).
 * Mọi lựa chọn kèm lý do và nội dung gửi khách sửa được.
 */
export function OrderSwapPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const [tab, setTab] = useState<Tab>('SAME');
  const [vehicleId, setVehicleId] = useState('');
  const [modelId, setModelId] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const order = useQuery({
    queryKey: ['rental-orders', id],
    queryFn: async () => { const r = await internalApi.get<OrderRow>(`/rental-orders/${id}`); return { order: r.data, etag: r.etag }; },
  });
  const options = useQuery({ queryKey: ['rental-orders', id, 'swap-options'], queryFn: async () => (await internalApi.get<SwapOptions>(`/rental-orders/${id}/vehicle-swap-options`)).data });

  const quote = useQuery({
    queryKey: ['rental-orders', id, 'cancellation-quote', 'FACILITY'],
    enabled: tab === 'CANCEL' && order.data?.order.rentalFeeDue !== undefined && !done,
    queryFn: async () => (await internalApi.get<{ rentalRefund: number; refundAmount: number; cancellable: boolean }>(
      '/rental-orders/' + id + '/cancellation-quote', { query: { cause: 'FACILITY' } },
    )).data,
  });
  const act = useMutation({
    mutationFn: () => {
      const common = { reason: reason.trim(), ...(message.trim() && { customerMessage: message.trim() }) };
      const ifMatch = order.data?.etag ? { ifMatch: order.data.etag } : {};
      if (tab === 'CANCEL') return internalApi.post<OrderRow>(`/rental-orders/${id}/cancel`, { ...ifMatch, body: { cause: 'FACILITY', reason: reason.trim() } });
      return internalApi.post<OrderRow>(`/rental-orders/${id}/vehicle-swap`, { ...ifMatch, body: { ...common, ...(tab === 'SAME' ? (vehicleId && { vehicleId }) : { vehicleModelId: modelId }) } });
    },
    onSuccess: async ({ data }) => {
      setConfirm(false);
      await queryClient.invalidateQueries({ queryKey: ['rental-orders'] });
      setDone(tab === 'CANCEL' ? 'Đã hủy đơn, hoàn toàn bộ cọc theo chính sách.' + (data.pendingRentalRefund ? ' Chờ hoàn tiền thuê tại quầy · ' + formatMoney(data.pendingRentalRefund) : '') : 'Đã đổi xe. Khách nhận thông báo.');
    },
  });

  if (order.isPending || options.isPending) return <SkeletonList rows={4} />;
  if (order.isError) return <ErrorBanner error={order.error} onRetry={() => void order.refetch()} />;
  const o = order.data.order;
  const errors = fieldErrorsOf(act.error);
  const noVehicle = act.error instanceof ApiError && act.error.status === 409 && act.error.code === 'NO_VEHICLE_AVAILABLE';
  const pickValid = tab === 'CANCEL' || (tab === 'SAME' ? true : modelId !== '');
  const canCancel = o.rentalFeeDue === undefined || (quote.data?.cancellable && !quote.isError && !quote.isFetching);
  const valid = (tab !== 'CANCEL' || canCancel) && reason.trim().length >= 5 && reason.trim().length <= (tab === 'CANCEL' ? 300 : 500) && pickValid;
  const sameOpts = options.data?.sameModel ?? [];
  const otherOpts = options.data?.otherModels ?? [];
  const sig = (t: Tab, label: string) => <button type="button" className={`chip${tab === t ? ' chip--on' : ''}`} onClick={() => { setTab(t); act.reset(); }}>{label}</button>;

  return (
    <div className="stack">
      <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Đổi xe hoặc hủy đơn</h1>
      <section className="card stack" aria-label="Đơn hiện tại">
        <dl className="kv">
          <dt>Xe hiện tại</dt><dd>{o.vehicle ? `${o.vehicle.modelName} · ${o.vehicle.plate}` : 'Chưa gán xe'}</dd>
          <dt>Nhận xe</dt><dd>{formatDateTime(o.pickupAt)}</dd>
          <dt>Trả xe</dt><dd>{formatDateTime(o.returnAt)}</dd>
        </dl>
      </section>
      {done ? <Banner tone="good" action={<Button kind="secondary" onClick={() => navigate(`/don/${id}`)}>Xem đơn</Button>}>{done}</Banner> : (
        <>
          <div className="inbox__filters" role="group" aria-label="Chọn thao tác">
            {sig('SAME', 'Đổi xe cùng mẫu')}{sig('OTHER', 'Đổi sang mẫu cùng loại')}{sig('CANCEL', 'Hủy đơn')}
          </div>
          {tab === 'SAME' ? (
            <section className="card stack" aria-label="Xe cùng mẫu còn trống">
              <h2 className="text-title" style={{ margin: 0 }}>Xe cùng mẫu còn trống</h2>
              {sameOpts.length === 0 ? <p style={{ margin: 0 }}>Không còn xe cùng mẫu trong khung giờ này.</p> : (
                <ul className="plain-list">
                  {sameOpts.map((v) => (
                    <li key={v.id}><label><input type="radio" name="veh" checked={vehicleId === v.id} onChange={() => setVehicleId(v.id)} /> {v.plate}</label></li>
                  ))}
                </ul>
              )}
              <p className="text-small text-muted" style={{ margin: 0 }}>Không chọn thì hệ thống tự chọn xe còn trống.</p>
            </section>
          ) : null}
          {tab === 'OTHER' ? (
            <section className="card stack" aria-label="Mẫu cùng loại">
              <h2 className="text-title" style={{ margin: 0 }}>Mẫu cùng loại</h2>
              {otherOpts.length === 0 ? <p style={{ margin: 0 }}>Không có mẫu cùng loại còn xe trống.</p> : (
                <ul className="plain-list">
                  {otherOpts.map((m) => (
                    <li key={m.vehicleModelId}><label><input type="radio" name="mdl" checked={modelId === m.vehicleModelId} onChange={() => setModelId(m.vehicleModelId)} /> {m.name} · {formatMoney(m.dailyRate)}/ngày ({m.rateDifference === 0 ? 'không chênh giá' : `${m.rateDifference > 0 ? 'nâng hạng miễn phí, giá niêm yết cao hơn' : 'thấp hơn'} ${formatMoney(Math.abs(m.rateDifference))}`})</label></li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
          {tab === 'CANCEL' ? <ErrorBanner error={quote.error} onRetry={() => void quote.refetch()} /> : null}
          {tab === 'CANCEL' ? <Banner tone="warning">Hủy đơn từ phía cơ sở: khách được hoàn toàn bộ tiền cọc. Không hoàn tác được.</Banner> : null}
          <section className="card stack" aria-label="Nội dung xử lý">
            <TextArea label="Lý do" required value={reason} onChange={(e) => setReason(e.target.value)} hint="Bắt buộc, ít nhất 5 ký tự" error={errors.reason} />
            {tab !== 'CANCEL' ? <TextArea label="Nội dung gửi khách" value={message} onChange={(e) => setMessage(e.target.value)} hint="Tùy chọn, sửa được trước khi gửi" /> : null}
          </section>
          {noVehicle ? <Banner tone="attention">Không còn xe trống thay thế trong khung giờ này. Hãy chọn mẫu khác hoặc hủy đơn.</Banner> : null}
          <ErrorBanner error={noVehicle || confirm || Object.keys(errors).length ? null : act.error} onReload={() => void order.refetch()} onRetry={() => act.mutate()} />
          <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
            <Button size="lg" kind={tab === 'CANCEL' ? 'danger' : 'primary'} disabled={!valid || !online || o.status !== 'CONFIRMED'} loading={act.isPending && !confirm} loadingLabel="Đang lưu..."
              onClick={() => (tab === 'CANCEL' ? setConfirm(true) : act.mutate())}>{tab === 'CANCEL' ? 'Hủy đơn' : 'Đổi xe'}</Button>
          </BottomActionBar>
        </>
      )}
      {confirm ? (
        <ConfirmDialog title="Hủy đơn?" confirmLabel="Hủy đơn" kind="danger" pending={act.isPending} onConfirm={() => { if (online && valid) act.mutate(); }} onCancel={() => setConfirm(false)}>
          Đơn {id} bị hủy và khách được hoàn toàn bộ cọc.
          {quote.data ? <dl className="kv">
            <dt>Hoàn cọc</dt><dd>{formatMoney(quote.data.refundAmount)}</dd>
            <dt>Hoàn tiền thuê</dt><dd>{formatMoney(quote.data.rentalRefund)}</dd>
          </dl> : null}
          <ErrorBanner error={act.error} onReload={() => void order.refetch()} />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
