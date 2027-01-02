import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useNow, useOnlineNow } from '../lib';
import { opsDrafts } from '../offline';
import { OrderSummary } from '../orderUi';
import { useOrder } from '../queries';

/** Mã biên bản nhận lại của một đơn, nhớ lại để mở lại màn không tạo biên bản thứ hai. */
export const returnInspectionKey = (orderId: string) => `return-inspection:${orderId}`;

/**
 * TN-08a Nhận lại xe: ghi số km và mức nhiên liệu hoặc pin lúc trả, rồi lập biên bản nhận lại.
 * Phí trễ do máy chủ tính (ân hạn G, quá M giờ tính thêm ngày); giao diện chỉ báo trễ và hiện số API trả.
 * Cần mạng: lệnh nhận lại đổi trạng thái đơn và xe (Mục 11.4).
 */
export function ReturnPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useOrder(id);
  const online = useOnlineNow();
  const now = useNow();
  const [odo, setOdo] = useState('');
  const [energy, setEnergy] = useState('');
  const [returner, setReturner] = useState('');
  const [lateFee, setLateFee] = useState<number | null>(null);

  async function openInspection(params: string) {
    const key = returnInspectionKey(id);
    const saved = await opsDrafts.load<string>(key).catch(() => undefined);
    const known = query.data?.order.returnInspectionId ?? saved?.value;
    const inspectionId = known ?? crypto.randomUUID();
    if (query.data?.order.returnInspectionId) {
      const view = await internalApi.get<{ status: string }>('/inspections/' + inspectionId);
      if (view.data.status === 'RECORDED') {
        navigate('/bien-ban/' + inspectionId + '/xac-nhan?don=' + id + '&loai=RETURN');
        return;
      }
    }
    if (!saved) await opsDrafts.save(key, inspectionId).catch(() => undefined);
    navigate(`/bien-ban/${inspectionId}?don=${id}&loai=RETURN${params}`, { state: { fresh: !known } });
  }

  const open = useMutation({ mutationFn: openInspection });
  const receive = useMutation({
    mutationFn: () => internalApi.post<{ lateFee: number }>(`/rental-orders/${id}/return`, {
      ...(query.data?.etag && { ifMatch: query.data.etag }),
      body: { odo: Number(odo), energyLevel: Number(energy), ...(returner.trim() && { returnedByName: returner.trim() }) },
    }),
    onSuccess: async (res) => {
      setLateFee(res.data.lateFee);
      await queryClient.invalidateQueries({ queryKey: ['orders', id] });
      await queryClient.invalidateQueries({ queryKey: ['work-queue'] });
    },
  });

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const { order } = query.data;
  const errors = fieldErrorsOf(receive.error);
  const received = order.status === 'RETURNED' || lateFee !== null;
  const lateMs = now - new Date(order.returnAt).getTime();
  const fee = lateFee ?? order.lateFee;
  const odoOk = /^\d+$/.test(odo);
  const energyOk = /^\d+$/.test(energy) && Number(energy) <= 100;
  const returnerOk = returner.trim() === '' || returner.trim().length >= 2;
  const reload = () => { receive.reset(); void query.refetch(); };

  if (!received && !order.allowedActions.includes('return')) {
    return (
      <div className="stack">
        <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>
        <Banner tone="info">Đơn này hiện không nhận lại xe được.</Banner>
      </div>
    );
  }

  return (
    <div className="stack">
      <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Nhận lại xe</h1>
      {!online ? <Banner tone="warning">Cần kết nối mạng để nhận lại xe.</Banner> : null}
      <ErrorBanner error={open.error} onRetry={() => open.mutate(open.variables ?? '')} />
      <ErrorBanner error={receive.error && Object.keys(errors).length === 0 ? receive.error : null} onReload={reload} onRetry={() => receive.mutate()} />
      <OrderSummary order={order} />

      {received ? (
        <>
          <Banner tone="good">Đã nhận lại xe lúc {formatDateTime(order.returnedAt ?? new Date(now).toISOString())}.</Banner>
          {fee > 0 ? <Banner tone="attention">Phí trả xe trễ {formatMoney(fee)} sẽ được tính khi quyết toán cọc.</Banner> : null}
          <BottomActionBar>
            <Button size="lg" loading={open.isPending} loadingLabel="Đang mở..." onClick={() => open.mutate(odo ? `&odo=${odo}&nl=${energy}` : '')}>Lập biên bản nhận lại</Button>
          </BottomActionBar>
        </>
      ) : (
        <>
          {lateMs > 0 ? <Banner tone="attention">Khách trả trễ so với giờ trả {formatDateTime(order.returnAt)}. Phí trễ do hệ thống tính khi nhận lại.</Banner> : null}
          <section className="card stack">
            <TextInput label="Số km hiện tại (ODO)" inputMode="numeric" required value={odo} onChange={(e) => setOdo(e.target.value.replace(/\D/g, ''))} error={errors.odo} />
            <TextInput label="Mức nhiên liệu hoặc pin (%)" inputMode="numeric" required value={energy} onChange={(e) => setEnergy(e.target.value.replace(/\D/g, ''))} error={errors.energyLevel ?? (energy !== '' && !energyOk ? 'Nhập mức từ 0 đến 100.' : undefined)} />
            <TextInput label="Người trả xe (nếu khác khách)" maxLength={100} value={returner} onChange={(e) => setReturner(e.target.value)} error={errors.returnedByName ?? (returnerOk ? undefined : 'Nhập ít nhất 2 ký tự hoặc để trống.')} />
          </section>
          <BottomActionBar>
            <Button size="lg" disabled={!odoOk || !energyOk || !returnerOk || !online} loading={receive.isPending} loadingLabel="Đang nhận lại xe..." onClick={() => receive.mutate()}>Nhận lại xe</Button>
          </BottomActionBar>
        </>
      )}
    </div>
  );
}
