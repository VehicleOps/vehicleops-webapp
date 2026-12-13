import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, ConfirmDialog, PhotoPicker, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { usePhotoUploads } from '../photos';
import type { AssignableUser, MaintenanceOrder } from '../types';
import { vehicleText } from '../vehicleText';

/**
 * TN-18 Lệnh bảo dưỡng: bắt đầu, gửi garage (biên bản kèm ảnh), nhận lại từ garage, đóng lệnh.
 * Đóng lệnh xong xe sang vệ sinh và kiểm tra sẵn sàng. Cần mạng (Mục 11.4).
 */
export function MaintenancePage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const query = useQuery({
    queryKey: ['maintenance', id],
    queryFn: async () => {
      const res = await internalApi.get<MaintenanceOrder>(`/maintenance-orders/${id}`);
      return { order: res.data, etag: res.etag };
    },
  });
  const handoverPhotos = usePhotoUploads('INSPECTION_PHOTO');
  const receiptPhotos = usePhotoUploads('INSPECTION_PHOTO');
  const [garageDialog, setGarageDialog] = useState(false);
  const [garageName, setGarageName] = useState('');
  const [garageContact, setGarageContact] = useState('');
  const [romId, setRomId] = useState('');
  const [result, setResult] = useState('');
  const [cost, setCost] = useState('');
  const [odo, setOdo] = useState('');
  const roms = useQuery({
    queryKey: ['assignable', 'ROM', query.data?.order.branchId],
    enabled: garageDialog && query.data?.order.status === 'IN_PROGRESS',
    queryFn: async () => (await internalApi.get<{ items: AssignableUser[] }>('/assignable-users', { query: { role: 'ROM', branchId: query.data?.order.branchId } })).data.items,
  });

  const etag = query.data?.etag;
  const withEtag = etag ? { ifMatch: etag } : {};
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['maintenance', id] }),
    queryClient.invalidateQueries({ queryKey: ['work-queue'] }),
  ]);
  const start = useMutation({ mutationFn: () => internalApi.post(`/maintenance-orders/${id}/start`, { ...withEtag }), onSuccess: refresh });
  const toGarage = useMutation({
    mutationFn: () => internalApi.post(`/maintenance-orders/${id}/send-to-garage`, {
      ...withEtag,
      body: { garageName: garageName.trim(), garageContact: garageContact.trim(), handoverPhotoFileIds: handoverPhotos.fileIds, ...(romId.trim() && { romApprovedBy: romId.trim() }) },
    }),
    onSuccess: async () => { setGarageDialog(false); await refresh(); },
  });
  const complete = useMutation({
    mutationFn: (garage: boolean) => internalApi.post(`/maintenance-orders/${id}/complete`, {
      ...withEtag,
      body: { result: result.trim(), ...(cost && { actualCost: Number(cost) }), odo: Number(odo), ...(garage && { receiptPhotoFileIds: receiptPhotos.fileIds }) },
    }),
    onSuccess: refresh,
  });

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const { order } = query.data;
  const status = statusPresentation('MaintenanceOrder', order.status);
  const reload = () => { start.reset(); toGarage.reset(); complete.reset(); void query.refetch(); };
  const resultErrors = fieldErrorsOf(complete.error);
  const garageErrors = fieldErrorsOf(toGarage.error);
  const resultOk = result.trim().length >= 3;
  const canComplete = online && resultOk && odo !== '';
  const atGarage = order.status === 'AT_GARAGE';
  const photosReady = !receiptPhotos.busy && !receiptPhotos.hasFailed && receiptPhotos.fileIds.length > 0;
  const garageOk = online && garageName.trim() !== '' && garageContact.trim() !== '' && (order.status !== 'IN_PROGRESS' || romId !== '') && handoverPhotos.fileIds.length > 0 && !handoverPhotos.busy && !handoverPhotos.hasFailed;

  return (
    <div className="stack">
      <Link to="/viec-hom-nay" className="link">← Việc hôm nay</Link>
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Lệnh bảo dưỡng {order.id}</h1>
        <StatusBadge tone={status.tone} label={status.label} />
      </div>
      {!online ? <Banner tone="warning">Cần kết nối mạng để thực hiện bước này.</Banner> : null}
      <ErrorBanner error={start.error ?? (Object.keys(resultErrors).length ? null : complete.error)} onReload={reload} onRetry={reload} />
      <section className="card stack" aria-label="Thông tin lệnh">
        <dl className="kv">
          <dt>Xe</dt><dd>{vehicleText(order)}</dd>
          <dt>Lý do</dt><dd>{order.reason}</dd>
          <dt>Người lập</dt><dd>{order.createdByName ?? order.createdBy}</dd>
          <dt>Lập lúc</dt><dd>{formatDateTime(order.createdAt)}</dd>
          {order.garageName ? <><dt>Garage</dt><dd>{order.garageName}</dd></> : null}
          {order.garageContact ? <><dt>Liên hệ garage</dt><dd>{order.garageContact}</dd></> : null}
          {order.result ? <><dt>Kết quả</dt><dd>{order.result}</dd></> : null}
        </dl>
      </section>

      {order.status === 'OPEN' ? (
        <BottomActionBar>
          <Button size="lg" disabled={!online} loading={start.isPending} loadingLabel="Đang bắt đầu..." onClick={() => start.mutate()}>Bắt đầu</Button>
          <Button size="lg" kind="secondary" disabled={!online} onClick={() => setGarageDialog(true)}>Gửi garage</Button>
        </BottomActionBar>
      ) : null}

      {order.status === 'IN_PROGRESS' ? (
        <>
          <section className="card stack" aria-label="Ghi kết quả">
            <TextArea label="Kết quả sửa chữa" required value={result} onChange={(e) => setResult(e.target.value)} error={resultErrors.result ?? (result !== '' && !resultOk ? 'Nhập ít nhất 3 ký tự.' : undefined)} />
            <TextInput label="Chi phí thực tế (đ)" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} error={resultErrors.actualCost} />
            <TextInput label="Số km sau bảo dưỡng (ODO)" required inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value.replace(/\D/g, ''))} error={resultErrors.odo} />
          </section>
          <BottomActionBar>
            <Button size="lg" disabled={!canComplete} loading={complete.isPending} loadingLabel="Đang đóng lệnh..." onClick={() => complete.mutate(false)}>Đóng lệnh</Button>
            <Button size="lg" kind="secondary" disabled={!online} onClick={() => setGarageDialog(true)}>Gửi garage</Button>
          </BottomActionBar>
        </>
      ) : null}

      {atGarage ? (
        <>
          <section className="card stack" aria-label="Nhận lại từ garage">
            <h2 className="text-h2" style={{ margin: 0 }}>Nhận lại từ garage</h2>
            <TextArea label="Kết quả sửa chữa" required value={result} onChange={(e) => setResult(e.target.value)} error={resultErrors.result ?? (result !== '' && !resultOk ? 'Nhập ít nhất 3 ký tự.' : undefined)} />
            <TextInput label="Chi phí thực tế (đ)" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} error={resultErrors.actualCost} />
            <TextInput label="Số km sau bảo dưỡng (ODO)" required inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value.replace(/\D/g, ''))} error={resultErrors.odo} />
            <PhotoPicker label="Ảnh biên bản nhận lại" items={receiptPhotos.items} max={6} onAdd={receiptPhotos.add} onRemove={receiptPhotos.remove} onRetry={receiptPhotos.retry} error={resultErrors.receiptPhotoFileIds} />
          </section>
          <BottomActionBar>
            <Button size="lg" disabled={!canComplete || !photosReady} loading={complete.isPending} loadingLabel="Đang đóng lệnh..." onClick={() => complete.mutate(true)}>Đóng lệnh</Button>
          </BottomActionBar>
        </>
      ) : null}

      {order.status === 'COMPLETED' ? (
        <>
          <Banner tone="good">Đã đóng lệnh bảo dưỡng. Xe chuyển sang vệ sinh và kiểm tra sẵn sàng.</Banner>
          <BottomActionBar>
            <Link to={`/xe/${order.vehicleId}/san-sang`} className="btn btn--primary btn--lg">Kiểm tra sẵn sàng</Link>
          </BottomActionBar>
        </>
      ) : null}
      {order.status === 'CANCELLED' ? <Banner tone="info">Lệnh đã bị hủy.</Banner> : null}

      {garageDialog ? (
        <ConfirmDialog title="Gửi garage" confirmLabel="Gửi garage" disabled={!garageOk} pending={toGarage.isPending} onCancel={() => { setGarageDialog(false); toGarage.reset(); }}
          onConfirm={() => { if (garageOk) toGarage.mutate(); }}>
          <div className="stack" style={{ maxHeight: '60dvh', overflowY: 'auto' }}>
            <ErrorBanner error={Object.keys(garageErrors).length ? null : toGarage.error} onReload={reload} onRetry={reload} />
            <TextInput label="Tên garage" required maxLength={150} value={garageName} onChange={(e) => setGarageName(e.target.value)} error={garageErrors.garageName} />
            <TextInput label="Liên hệ garage" required maxLength={150} value={garageContact} onChange={(e) => setGarageContact(e.target.value)} error={garageErrors.garageContact} hint="Số điện thoại hoặc thông tin người liên hệ." />
            <PhotoPicker label="Ảnh biên bản giao xe" items={handoverPhotos.items} max={6} onAdd={handoverPhotos.add} onRemove={handoverPhotos.remove} onRetry={handoverPhotos.retry} error={garageErrors.handoverPhotoFileIds} />
            {order.status === 'IN_PROGRESS' ? (
              <Select label="Quản lý đồng ý" required value={romId} onChange={(e) => setRomId(e.target.value)} error={garageErrors.romApprovedBy} hint="Lệnh đang sửa nội bộ cần quản lý khác đồng ý.">
                <option value="">Chọn quản lý</option>
                {(roms.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name} ({r.staffCode})</option>)}
              </Select>
            ) : null}
            <ErrorBanner error={roms.error} onRetry={() => void roms.refetch()} />
          </div>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
