import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatDateTime, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { DemandStrip } from '../DemandStrip';
import { useOnlineNow } from '../lib';
import type { ListResponse, MaintenanceOrder, Vehicle } from '../types';
import { useDecider } from './DecisionPanes';
import { maintenanceDate as ymd, maintenanceErrors } from './maintenanceSchedule';

const NOT_READY: Record<string, string> = {
  RESERVED: 'Xe đang giữ cho đơn: hẹn ngày sau lượt thuê hoặc đổi xe cho đơn trước',
  IN_USE: 'Xe đang cho thuê. Hãy hẹn ngày sau khi trả xe.',
  RETURNED_INSPECTING: 'Xe đang kiểm tra sau khi trả: hãy hẹn ngày.',
  CLEANING: 'Xe đang vệ sinh, kiểm tra sẵn sàng: hãy hẹn ngày.',
};

export function MaintenanceDuePane({ vehicleId, nextTo }: { vehicleId: string; nextTo: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const decider = useDecider();
  const online = useOnlineNow();
  const [requested, setChoice] = useState<'NOW' | 'LATER'>('NOW');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(ymd(7));
  const [result, setResult] = useState<{ text: string; by: string } | null>(null);

  const vehicle = useQuery({ queryKey: ['vehicles', vehicleId], queryFn: async () => { const r = await internalApi.get<Vehicle>(`/vehicles/${vehicleId}`); return { vehicle: r.data, etag: r.etag }; } });
  const status = vehicle.data?.vehicle.status;
  // Mở lệnh định kỳ ngay chỉ khi xe đang sẵn sàng; các trạng thái khác chỉ hẹn ngày.
  const notReady = status !== undefined && status !== 'AVAILABLE';
  const choice = notReady ? 'LATER' : requested;
  const history = useQuery({
    queryKey: ['maintenance-orders', 'vehicle', vehicleId],
    queryFn: async () => (await internalApi.get<ListResponse<MaintenanceOrder>>('/maintenance-orders', { query: { vehicleId, pageSize: 10 } })).data.items,
  });
  const save = useMutation({
    mutationFn: async () => {
      await internalApi.post('/maintenance-orders', {
        body: { vehicleId, reason: reason.trim(), ...(choice === 'LATER' && { scheduledStartAt: date }) },
      });
    },
    onSuccess: async () => {
      await Promise.all(['vehicles', 'maintenance-orders'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      setResult({ text: choice === 'NOW' ? 'Đã mở lệnh bảo dưỡng. Xe ngưng nhận đơn mới.' : `Đã hẹn bảo dưỡng ngày ${formatDate(date)}.`, by: decider() });
    },
  });
  if (vehicle.isPending) return <SkeletonList rows={3} />;
  if (vehicle.isError) return <ErrorBanner error={vehicle.error} onRetry={() => void vehicle.refetch()} />;
  const v = vehicle.data.vehicle;
  const errors = maintenanceErrors(save.error);
  const valid = reason.trim().length >= 5 && (choice === 'NOW' || (date >= ymd(1) && date <= ymd(30)));

  return (
    <div className="inbox__detail">
      <section className="card stack" aria-label="Xe đến hạn bảo dưỡng">
        <h2 className="text-h2" style={{ margin: 0 }}>Bảo dưỡng định kỳ · {v.plate}</h2>
        <dl className="kv kv--facts">
          <div><dt>Xe</dt><dd>{v.modelName} · {v.plate}</dd></div>
          <div><dt>Số km hiện tại</dt><dd>{v.odo.toLocaleString('vi-VN')}</dd></div>
          <div><dt>Trạng thái</dt><dd><StatusBadge {...statusPresentation('Vehicle', v.status)} /></dd></div>
        </dl>
      </section>
      {!result ? <Banner tone="warning">Xe đã đến hạn bảo dưỡng định kỳ. Khi chưa quyết định, điều kiện kiểm tra sẵn sàng về bảo dưỡng chưa đạt.</Banner> : null}
      <DemandStrip branchId={v.branchId} days={30} onPick={(d) => { save.reset(); setChoice('LATER'); setDate(d); }} />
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
          <Select label="Quyết định" value={choice} onChange={(e) => { save.reset(); setChoice(e.target.value as 'NOW' | 'LATER'); }}>
            <option value="NOW" disabled={notReady}>Bảo dưỡng ngay</option>
            <option value="LATER">Hẹn ngày</option>
          </Select>
          {notReady ? <Banner tone="info">{NOT_READY[status] ?? 'Xe chưa sẵn sàng: hãy hẹn ngày.'}</Banner> : null}
          {choice === 'LATER' ? <TextInput label="Ngày bảo dưỡng" type="date" required min={ymd(1)} max={ymd(30)} value={date} onChange={(e) => { save.reset(); setDate(e.target.value); }} hint="Từ ngày mai đến 30 ngày tới" error={errors.scheduledStartAt} /> : null}
          <TextArea label="Lý do" required value={reason} onChange={(e) => setReason(e.target.value)} hint="Bắt buộc, ít nhất 5 ký tự" error={errors.reason} />
        </section>
      )}
      {choice === 'NOW' && errors.scheduledStartAt ? <Banner tone="attention">{errors.scheduledStartAt}</Banner> : null}
      <ErrorBanner error={errors.scheduledStartAt || errors.reason ? null : save.error} onReload={() => void vehicle.refetch()} onRetry={() => save.mutate()} />
      <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button size="lg" disabled={!valid || !online || Boolean(result)} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu quyết định</Button>
      </BottomActionBar>
    </div>
  );
}
