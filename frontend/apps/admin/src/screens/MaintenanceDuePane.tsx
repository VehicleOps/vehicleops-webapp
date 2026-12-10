import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatDateTime, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { DemandStrip } from '../DemandStrip';
import { useOnlineNow } from '../lib';
import type { ListResponse, MaintenanceOrder, Vehicle } from '../types';
import { useDecider } from './DecisionPanes';

/** Ngày YYYY-MM-DD theo giờ Việt Nam, cộng `days` ngày. */
function ymd(days: number): string {
  return new Date(Date.now() + days * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
}

/**
 * QT-08a Cờ bảo dưỡng đến hạn: "Bảo dưỡng ngay" (mở lệnh, xe ngưng nhận đơn mới) hoặc "Hẹn ngày"
 * (sau lượt thuê kế tiếp, tối đa 30 ngày). Cờ chưa quyết định làm điều kiện kiểm tra sẵn sàng về bảo dưỡng không đạt.
 */
export function MaintenanceDuePane({ vehicleId, nextTo }: { vehicleId: string; nextTo: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const decider = useDecider();
  const online = useOnlineNow();
  const [choice, setChoice] = useState<'NOW' | 'LATER'>('NOW');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(ymd(7));
  const [result, setResult] = useState<{ text: string; by: string } | null>(null);

  const vehicle = useQuery({ queryKey: ['vehicles', vehicleId], queryFn: async () => { const r = await internalApi.get<Vehicle>(`/vehicles/${vehicleId}`); return { vehicle: r.data, etag: r.etag }; } });
  const history = useQuery({
    queryKey: ['maintenance-orders', 'vehicle', vehicleId],
    queryFn: async () => (await internalApi.get<ListResponse<MaintenanceOrder>>('/maintenance-orders', { query: { vehicleId, pageSize: 10 } })).data.items,
  });
  const save = useMutation({
    mutationFn: async () => {
      if (choice === 'NOW') await internalApi.post('/maintenance-orders', { body: { vehicleId, reason: reason.trim() } });
      else await internalApi.post(`/vehicles/${vehicleId}/maintenance-deferral`, { ...(vehicle.data?.etag && { ifMatch: vehicle.data.etag }), body: { deferUntil: date, reason: reason.trim() } });
    },
    onSuccess: async () => {
      await Promise.all(['vehicles', 'maintenance-orders'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      setResult({ text: choice === 'NOW' ? 'Đã mở lệnh bảo dưỡng. Xe ngưng nhận đơn mới.' : `Đã hẹn bảo dưỡng đến ${formatDate(date)}.`, by: decider() });
    },
  });
  if (vehicle.isPending) return <SkeletonList rows={3} />;
  if (vehicle.isError) return <ErrorBanner error={vehicle.error} onRetry={() => void vehicle.refetch()} />;
  const v = vehicle.data.vehicle;
  const errors = fieldErrorsOf(save.error);
  const valid = reason.trim().length >= 5 && (choice === 'NOW' || date > ymd(0));

  return (
    <div className="inbox__detail">
      <section className="card stack" aria-label="Xe đến hạn bảo dưỡng">
        <h2 className="text-h2" style={{ margin: 0 }}>Bảo dưỡng định kỳ · {v.plate}</h2>
        <dl className="kv">
          <dt>Xe</dt><dd>{v.modelName} · {v.plate}</dd>
          <dt>Số km hiện tại</dt><dd>{v.odo.toLocaleString('vi-VN')}</dd>
          <dt>Trạng thái</dt><dd><StatusBadge {...statusPresentation('Vehicle', v.status)} /></dd>
        </dl>
      </section>
      <Banner tone="warning">Xe đã đến hạn bảo dưỡng định kỳ. Khi chưa quyết định, điều kiện kiểm tra sẵn sàng về bảo dưỡng chưa đạt.</Banner>
      <DemandStrip branchId={v.branchId} days={30} onPick={(d) => { setChoice('LATER'); setDate(d); }} />
      {history.data && history.data.length > 0 ? (
        <section className="card stack" aria-label="Lịch sử bảo dưỡng">
          <h3 className="text-title" style={{ margin: 0 }}>Lịch sử bảo dưỡng</h3>
          <ul className="plain-list">
            {history.data.map((h) => <li key={h.id}>{h.id} · {formatDateTime(h.createdAt)} · {h.reason} · <StatusBadge {...statusPresentation('MaintenanceOrder', h.status)} /></li>)}
          </ul>
        </section>
      ) : null}
      {result ? (
        <Banner tone="good" action={<Button kind="secondary" onClick={() => void queryClient.invalidateQueries({ queryKey: ['decision-inbox'] }).then(() => navigate(nextTo))}>Tiếp tục</Button>}>
          {result.text}<br />{result.by}
        </Banner>
      ) : (
        <section className="card stack" aria-label="Quyết định của quản lý">
          <Select label="Quyết định" value={choice} onChange={(e) => setChoice(e.target.value as 'NOW' | 'LATER')}>
            <option value="NOW">Bảo dưỡng ngay</option>
            <option value="LATER">Hẹn ngày</option>
          </Select>
          {choice === 'LATER' ? <TextInput label="Ngày bảo dưỡng" type="date" min={ymd(1)} max={ymd(30)} value={date} onChange={(e) => setDate(e.target.value)} hint="Sau lượt thuê kế tiếp, tối đa 30 ngày" error={errors.deferUntil} /> : null}
          <TextArea label="Lý do" required value={reason} onChange={(e) => setReason(e.target.value)} hint="Bắt buộc, ít nhất 5 ký tự" error={errors.reason} />
        </section>
      )}
      <ErrorBanner error={save.error && Object.keys(errors).length === 0 ? save.error : null} onReload={() => void vehicle.refetch()} onRetry={() => save.mutate()} />
      <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button size="lg" disabled={!valid || !online || Boolean(result)} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu quyết định</Button>
      </BottomActionBar>
    </div>
  );
}
