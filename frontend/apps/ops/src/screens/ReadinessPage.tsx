import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, ConfirmDialog, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import type { CleaningChecklist, ReadinessPreview, ReadinessResult, Vehicle } from '../types';

function useVehicle(id: string) {
  return useQuery({
    queryKey: ['vehicles', id],
    queryFn: async () => {
      const res = await internalApi.get<Vehicle>(`/vehicles/${id}`);
      return { vehicle: res.data, etag: res.etag };
    },
  });
}

/**
 * TN-14 Kiểm tra sẵn sàng C1–C6. Xe vừa nhận lại thì gửi vệ sinh hoặc chuyển bảo dưỡng (a);
 * xe đang vệ sinh thì ghi danh mục vệ sinh, mức năng lượng, phụ kiện rồi xác nhận (c). C4 đến C6 do máy chủ quyết định
 * khi xác nhận; màn chỉ hiện trước điều kiện C1 và C4 để NVVH biết xe sẽ chờ ROM (b). Cần mạng (Mục 11.4).
 */
export function ReadinessPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const vehicleQuery = useVehicle(id);
  const [energy, setEnergy] = useState('');
  const [cleanOk, setCleanOk] = useState(false);
  const preview = useQuery({
    queryKey: ['vehicles', id, 'readiness-preview'],
    queryFn: async () => (await internalApi.get<ReadinessPreview>('/vehicles/' + id + '/readiness-checks')).data,
  });
  const pv = preview.data;
  const measure = pv?.C2 === null;
  const measured = /^\d+$/.test(energy) && Number(energy) <= 100;
  const checklist = useQuery({
    enabled: !!pv && !measure,
    queryKey: ['vehicles', id, 'cleaning'],
    queryFn: async () => (await internalApi.get<CleaningChecklist>(`/vehicles/${id}/cleaning-checklist`)).data,
  });
  const [accessoriesOk, setAccessoriesOk] = useState(false);
  const [readings, setReadings] = useState<{ odo: string; energy: string } | null>(null);
  const [maintenanceReason, setMaintenanceReason] = useState<string | null>(null);
  const [result, setResult] = useState<ReadinessResult | null>(null);

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['vehicles', id] }),
    queryClient.invalidateQueries({ queryKey: ['work-queue'] }),
  ]);
  const etag = vehicleQuery.data?.etag;
  const withEtag = etag ? { ifMatch: etag } : {};

  const toggle = useMutation({
    mutationFn: (item: { code: string; done: boolean }) => internalApi.put(`/vehicles/${id}/cleaning-checklist`, { body: { items: [item] } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['vehicles', id, 'cleaning'] }),
  });
  const sendClean = useMutation({
    mutationFn: () => internalApi.post(`/vehicles/${id}/send-to-cleaning`, { ...withEtag }),
    onSuccess: refresh,
  });
  const sendMaintenance = useMutation({
    mutationFn: (reason: string) => internalApi.post(`/vehicles/${id}/send-to-maintenance`, { ...withEtag, body: { reason } }),
    onSuccess: async () => { setMaintenanceReason(null); await refresh(); },
  });
  const saveReadings = useMutation({
    mutationFn: (r: { odo: string; energy: string }) => internalApi.patch(`/vehicles/${id}/readings`, { ...withEtag, body: { odo: Number(r.odo), energyLevel: Number(r.energy) } }),
    onSuccess: async () => { setReadings(null); await refresh(); },
  });
  const confirm = useMutation({
    mutationFn: (checks: { C1: boolean; C3: boolean }) => internalApi.post<ReadinessResult>(`/vehicles/${id}/readiness-checks`, { ...withEtag, body: measure && pv ? {
      confirmed: true, energyLevel: Number(energy),
      checks: { ...checks, C2: Number(energy) >= pv.detail.energyMin, C4: pv.C4, C5: pv.C5, C6: pv.C6 },
    } : { confirmed: true, checks } }),
    onSuccess: async (res) => { setResult(res.data); await refresh(); },
  });

  if (vehicleQuery.isPending || preview.isPending || (preview.isSuccess && !measure && checklist.isPending)) return <SkeletonList rows={4} />;
  if (vehicleQuery.isError || preview.isError || (!measure && checklist.isError)) {
    return <ErrorBanner error={vehicleQuery.error ?? preview.error ?? checklist.error} onRetry={() => { void vehicleQuery.refetch(); void preview.refetch(); if (!measure) void checklist.refetch(); }} />;
  }
  const { vehicle } = vehicleQuery.data;
  const status = statusPresentation('Vehicle', vehicle.status);
  const cleaned = measure ? cleanOk : !!checklist.data?.items.every((i) => i.done);
  const blockers = pv?.detail.openIncidentIds ?? [];
  const reload = () => { void vehicleQuery.refetch(); void preview.refetch(); sendClean.reset(); sendMaintenance.reset(); confirm.reset(); saveReadings.reset(); };
  const failure = sendClean.error ?? confirm.error ?? toggle.error;
  const readingErrors = fieldErrorsOf(saveReadings.error);
  const reasonOk = (maintenanceReason ?? '').trim().length >= 5;
  const energyValid = readings !== null && /^\d+$/.test(readings.energy) && Number(readings.energy) <= 100;
  const odoValid = readings !== null && /^\d+$/.test(readings.odo);

  return (
    <div className="stack">
      <Link to="/viec-hom-nay" className="link">← Việc hôm nay</Link>
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Kiểm tra sẵn sàng</h1>
        <StatusBadge tone={status.tone} label={status.label} />
      </div>
      {!online ? <Banner tone="warning">Cần kết nối mạng để thực hiện bước này.</Banner> : null}
      <ErrorBanner error={failure && Object.keys(fieldErrorsOf(failure)).length === 0 ? failure : null} onReload={reload} onRetry={() => reload()} />

      <section className="card stack" aria-label="Thông tin xe">
        <dl className="kv">
          <dt>Xe</dt><dd>{vehicle.modelName} · {vehicle.plate}</dd>
          <dt>Số km</dt><dd>{vehicle.odo.toLocaleString('vi-VN')} km</dd>
          {!measure ? <><dt>Nhiên liệu hoặc pin</dt><dd>{vehicle.energyLevel}%</dd></> : null}
          <dt>Giấy tờ xe hết hạn</dt><dd>{vehicle.docsExpireAt ? new Date(vehicle.docsExpireAt).toLocaleDateString('vi-VN') : 'Chưa có'}</dd>
        </dl>
      </section>

      {result ? <ResultBanner result={result} /> : null}

      {vehicle.status === 'RETURNED_INSPECTING' ? (
        <>
          <Banner tone="info">Xe vừa được nhận lại. Gửi vệ sinh nếu không có hư hỏng cần sửa, hoặc chuyển bảo dưỡng.</Banner>
          <BottomActionBar>
            <Button size="lg" disabled={!online} loading={sendClean.isPending} loadingLabel="Đang gửi..." onClick={() => sendClean.mutate()}>Gửi vệ sinh</Button>
            <Button size="lg" kind="secondary" disabled={!online} onClick={() => setMaintenanceReason('')}>Chuyển bảo dưỡng</Button>
          </BottomActionBar>
        </>
      ) : vehicle.status === 'CLEANING' && !result ? (
        <>
          <section className="card stack" aria-label="Vệ sinh">
            <h2 className="text-h2" style={{ margin: 0 }}>Danh mục vệ sinh</h2>
            {measure ? <Checkbox label="Đã kiểm tra vệ sinh và an toàn cơ bản" checked={cleanOk} onChange={(e) => setCleanOk(e.target.checked)} /> : checklist.data?.items.map((item) => (
              <Checkbox key={item.code} label={item.label} checked={item.done} disabled={!online || toggle.isPending} onChange={(e) => toggle.mutate({ code: item.code, done: e.target.checked })} />
            ))}
          </section>

          <section className="card stack" aria-label="Điều kiện sẵn sàng">
            <h2 className="text-h2" style={{ margin: 0 }}>Điều kiện sẵn sàng</h2>
            <ul className="plain-list">
              <li><StatusBadge tone={cleaned ? 'good' : 'attention'} label={cleaned ? 'Đạt' : 'Chưa đạt'} /> Vệ sinh và an toàn cơ bản</li>
              <li>
                {measure ? <TextInput label="Mức nhiên liệu hoặc pin (%)" inputMode="numeric" value={energy} required
                  onChange={(e) => setEnergy(e.target.value)} error={energy && !measured ? 'Nhập mức từ 0 đến 100.' : undefined}
                  hint={!measured ? 'Chờ đo' : Number(energy) >= pv.detail.energyMin ? 'Đạt' : 'Chưa đạt mức tối thiểu ' + pv.detail.energyMin + '%'} /> : <>
                <StatusBadge tone={pv ? (pv.C2 ? 'good' : 'attention') : 'neutral'} label={pv ? (pv.C2 ? 'Đạt' : 'Chưa đạt') : 'Đang kiểm tra'} />
                {' '}Mức nhiên liệu hoặc pin {vehicle.energyLevel}%{pv ? ` (tối thiểu ${pv.detail.energyMin}%)` : ''}
                <Button kind="ghost" size="md" disabled={!online} onClick={() => setReadings({ odo: String(vehicle.odo), energy: String(vehicle.energyLevel) })}>Cập nhật mức năng lượng</Button></>}
              </li>
              <li><Checkbox label="Phụ kiện đủ (xe điện có cáp sạc)" checked={accessoriesOk} onChange={(e) => setAccessoriesOk(e.target.checked)} /></li>
              <li>
                <StatusBadge tone={pv ? (blockers.length ? 'waiting' : 'good') : 'neutral'} label={pv ? (blockers.length ? 'Chờ quản lý' : 'Đạt') : 'Đang kiểm tra'} /> Không còn sự cố mở
                {blockers.map((b) => <Link key={b} to={`/su-co/${b}`} className="link"> {b}</Link>)}
              </li>
              <li><StatusBadge tone={pv ? (pv.C5 ? 'good' : 'waiting') : 'neutral'} label={pv ? (pv.C5 ? 'Đạt' : 'Chờ quản lý') : 'Đang kiểm tra'} /> {pv?.detail.maintenanceDue ? 'Đến hạn bảo dưỡng theo số km, chờ quản lý quyết định' : 'Không có cờ bảo dưỡng chưa quyết định'}</li>
              <li><StatusBadge tone={pv ? (pv.C6 ? 'good' : 'attention') : 'neutral'} label={pv ? (pv.C6 ? 'Đạt' : 'Chưa đạt') : 'Đang kiểm tra'} /> Đăng kiểm và bảo hiểm còn hiệu lực</li>
            </ul>
          </section>
          {measure && (!measured || !cleaned || !accessoriesOk || Number(energy) < pv.detail.energyMin) ? <Banner tone="waiting">Kiểm tra vệ sinh, phụ kiện và mức năng lượng trước khi xác nhận.</Banner> : blockers.length > 0 || !cleaned || (pv && !pv.C5) ? <Banner tone="waiting">Điều kiện chưa đạt sẽ chuyển xe sang bảo dưỡng; sự cố chưa xử lý cần quản lý quyết định trước.</Banner> : <Banner tone="good">Đủ điều kiện để xác nhận sẵn sàng.</Banner>}
          <BottomActionBar>
            <Button size="lg" disabled={!online || (measure && (!measured || !cleaned || !accessoriesOk || Number(energy) < pv.detail.energyMin))} loading={confirm.isPending} loadingLabel="Đang xác nhận..."
              onClick={() => confirm.mutate({ C1: cleaned, C3: accessoriesOk })}>
              Xác nhận sẵn sàng
            </Button>
          </BottomActionBar>
        </>
      ) : !result ? (
        <Banner tone="info">Xe đang ở trạng thái "{status.label}", không cần kiểm tra sẵn sàng lúc này.</Banner>
      ) : null}

      {readings ? (
        <ConfirmDialog title="Cập nhật mức năng lượng" confirmLabel="Lưu" pending={saveReadings.isPending} onCancel={() => setReadings(null)}
          onConfirm={() => { if (odoValid && energyValid) saveReadings.mutate(readings); }}>
          <div className="stack">
            <TextInput label="Số km hiện tại (ODO)" inputMode="numeric" value={readings.odo} onChange={(e) => setReadings({ ...readings, odo: e.target.value.replace(/\D/g, '') })} error={readingErrors.odo} />
            <TextInput label="Mức nhiên liệu hoặc pin (%)" inputMode="numeric" value={readings.energy} onChange={(e) => setReadings({ ...readings, energy: e.target.value.replace(/\D/g, '') })}
              error={readingErrors.energyLevel ?? (readings.energy !== '' && !energyValid ? 'Nhập mức từ 0 đến 100.' : undefined)} />
          </div>
        </ConfirmDialog>
      ) : null}
      {maintenanceReason !== null ? (
        <ConfirmDialog title="Chuyển bảo dưỡng" confirmLabel="Chuyển bảo dưỡng" pending={sendMaintenance.isPending} onCancel={() => setMaintenanceReason(null)}
          onConfirm={() => { if (reasonOk) sendMaintenance.mutate(maintenanceReason.trim()); }}>
          <TextArea label="Lý do" required value={maintenanceReason} onChange={(e) => setMaintenanceReason(e.target.value)} error={maintenanceReason !== '' && !reasonOk ? 'Nhập ít nhất 5 ký tự.' : fieldErrorsOf(sendMaintenance.error).reason} />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

function ResultBanner({ result }: { result: ReadinessResult }) {
  if (result.result === 'PASSED') return <Banner tone="good">Xe đã sẵn sàng cho lượt thuê tiếp theo.</Banner>;
  if (result.result === 'FAILED_DOCUMENTS') return <Banner tone="attention">Giấy tờ xe đã hết hạn. Xe chuyển sang ngưng khai thác, quản lý sẽ xử lý.</Banner>;
  return (
    <Banner tone="waiting" action={result.maintenanceOrderId ? <Link to={`/bao-duong/${result.maintenanceOrderId}`} className="btn btn--secondary btn--md">Xem lệnh bảo dưỡng</Link> : undefined}>
      Chưa đạt điều kiện sẵn sàng. Xe chuyển sang bảo dưỡng và đã lập lệnh.
    </Banner>
  );
}
