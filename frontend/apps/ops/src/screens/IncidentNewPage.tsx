import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CUSTOMER_INCIDENT_TYPES, formatDateTime, statusPresentation } from '@vehicleops/domain';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, compressImage, PhotoPicker, Select, TextArea } from '@vehicleops/ui';
import type { PhotoItem } from '@vehicleops/ui';
import type { UploadRef } from '@vehicleops/offline';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { opsQueue, useQueuedCommands } from '../offline';
import { usePhotoUploads } from '../photos';
import { useBranchVehicles, useOrder, useVehicleRentals } from '../queries';
import type { Incident, Vehicle } from '../types';

const MAX_PHOTOS = 6;
const RENTING = ['IN_PROGRESS', 'OVERDUE'];

function OfflineIncidentStatus({ recordKey, description, photoCount }: { recordKey: string; description: string; photoCount: number }) {
  const [command] = useQueuedCommands(recordKey);
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Ghi nhận sự cố</h1>
      {command?.status === 'failed' ? (
        <Banner tone="attention">Chưa gửi được sự cố. Mở hàng đợi đồng bộ để kiểm tra và thử lại.</Banner>
      ) : command ? (
        <Banner tone="good">Đã lưu sự cố trên máy, chờ đồng bộ.</Banner>
      ) : (
        <Banner tone="info">Kiểm tra kết quả trong danh sách sự cố.</Banner>
      )}
      <section className="card stack">
        <strong>Mô tả</strong>
        <span>{description}</span>
        <span>{photoCount} ảnh bằng chứng</span>
      </section>
      <Link to="/su-co" className="btn btn--secondary btn--md">Về danh sách sự cố</Link>
    </div>
  );
}

/**
 * TN-16 Ghi nhận sự cố. Chọn xe theo biển số, đơn đang thuê tự điền (đường dẫn có thể điền sẵn `xe`, `don`);
 * có thể tạm giữ xe (xe sang ngưng khai thác). Đơn đã nhận lại chỉ gắn khi nhân viên chọn.
 * Có mạng: tải ảnh và gửi ngay. Mất mạng: ảnh và lệnh ghi nhận lưu vào hàng đợi, gửi khi có mạng (Mục 11.4);
 * tạm giữ xe cần mạng vì phải biết mã sự cố trước.
 */
export function IncidentNewPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const photos = usePhotoUploads('INCIDENT_PHOTO');
  const [pickedVehicle, setPickedVehicle] = useState(params.get('xe'));
  const [pickedOrder, setPickedOrder] = useState(params.get('don'));
  const presetOrder = useOrder(pickedOrder ?? '', pickedVehicle === null && Boolean(pickedOrder));
  const vehicleId = pickedVehicle ?? presetOrder.data?.order.vehicleId ?? '';
  const vehicles = useBranchVehicles();
  const vehicle = vehicles.data?.find((v) => v.id === vehicleId);
  const rentals = useVehicleRentals(vehicle);
  const renting = rentals.data?.find((o) => RENTING.includes(o.status));
  const orderId = pickedOrder ?? renting?.id ?? '';
  const order = rentals.data?.find((o) => o.id === orderId);
  // Mất mạng mà chưa có bản lưu thì truy vấn tạm dừng, không báo lỗi.
  const noVehicleList = !vehicles.data && (vehicles.isError || vehicles.fetchStatus === 'paused');
  const noRentalList = Boolean(vehicle) && !rentals.data && (rentals.isError || rentals.fetchStatus === 'paused');
  const [type, setType] = useState('DAMAGE');
  const [description, setDescription] = useState('');
  const [hold, setHold] = useState(false);
  const [held, setHeld] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [queuedPhotos, setQueuedPhotos] = useState<{ ref: UploadRef; name: string; url?: string }[]>([]);
  const key = useRef<{ sig: string; value: string } | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const body = { type, description: description.trim(), photoFileIds: photos.fileIds, ...(vehicleId && { vehicleId }), ...(orderId && { rentalOrderId: orderId }) };
      const sig = JSON.stringify(body);
      if (key.current?.sig !== sig) key.current = { sig, value: newIdempotencyKey() };
      const incident = created ? { id: created } : (await internalApi.post<Incident>('/incidents', { idempotencyKey: key.current.value, body })).data;
      setCreated(incident.id);
      if (hold && vehicleId && !held) {
        const v = await internalApi.get<Vehicle>(`/vehicles/${vehicleId}`);
        await internalApi.post(`/vehicles/${vehicleId}/out-of-service`, { ...(v.etag && { ifMatch: v.etag }), body: { reason: description.trim(), incidentId: incident.id } });
        setHeld(true);
      }
      return incident.id;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ['incidents'] });
      await queryClient.invalidateQueries({ queryKey: ['work-queue'] });
      navigate(`/su-co/${id}`);
    },
  });

  async function addPhotos(files: File[]) {
    if (online) return photos.add(files);
    const added: { ref: UploadRef; name: string; url?: string }[] = [];
    for (const file of files) {
      const smaller = await compressImage(file);
      const ref = await opsQueue.enqueueUpload(smaller, smaller.name, 'INCIDENT_PHOTO');
      added.push({ ref, name: file.name, ...(typeof URL.createObjectURL === 'function' && { url: URL.createObjectURL(file) }) });
    }
    setQueuedPhotos((l) => [...l, ...added]);
  }
  const pickerItems: PhotoItem[] = [
    ...photos.items,
    ...queuedPhotos.map((q): PhotoItem => ({ id: q.ref.$upload, name: q.name, status: 'queued', ...(q.url && { previewUrl: q.url }) })),
  ];

  const saveOffline = useMutation({
    mutationFn: async () => {
      const body = { id: crypto.randomUUID(), type, description: description.trim(), photoFileIds: [...photos.fileIds, ...queuedPhotos.map((q) => q.ref)], ...(vehicleId && { vehicleId }), ...(orderId && { rentalOrderId: orderId }) };
      return opsQueue.enqueue({ recordKey: `incident:${body.id}`, method: 'POST', path: '/incidents', body });
    },
  });

  const errors = fieldErrorsOf(create.error);
  const target = vehicleId !== '' || orderId !== '';
  if (saveOffline.data) {
    return <OfflineIncidentStatus recordKey={saveOffline.data.recordKey} description={description} photoCount={pickerItems.length} />;
  }
  const valid = target && description.trim().length >= 5 && !photos.busy && !photos.hasFailed;
  return (
    <div className="stack">
      <Link to="/su-co" className="link">← Sự cố</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Ghi nhận sự cố</h1>
      {!online ? <Banner tone="warning">Đang ngoại tuyến. Sự cố và ảnh sẽ được lưu trên máy và gửi khi có mạng.</Banner> : null}
      <ErrorBanner error={create.error && Object.keys(errors).length === 0 ? create.error : null} onRetry={() => create.mutate()} />
      {created && create.isError ? <Banner tone="info">Sự cố {created} đã được ghi nhận; bước tạm giữ xe chưa xong, bấm thử lại.</Banner> : null}
      <section className="card stack">
        {noVehicleList ? <Banner tone="warning" action={<Button kind="secondary" onClick={() => void vehicles.refetch()}>Thử lại</Button>}>Chưa tải được danh sách xe.</Banner> : null}
        <Select label="Xe" required value={vehicleId} error={errors.vehicleId} onChange={(e) => { setPickedVehicle(e.target.value); setPickedOrder(null); }}>
          <option value="">{vehicles.isLoading ? 'Đang tải danh sách xe...' : 'Chọn xe theo biển số'}</option>
          {vehicleId !== '' && !vehicle ? <option value={vehicleId}>Xe đã chọn sẵn</option> : null}
          {[...(vehicles.data ?? [])].sort((a, b) => a.plate.localeCompare(b.plate)).map((v) => <option key={v.id} value={v.id}>{v.plate} · {v.modelName}</option>)}
        </Select>
        {vehicleId !== '' || orderId !== '' ? (
          <Select label="Đơn thuê liên quan" value={orderId} error={errors.rentalOrderId} onChange={(e) => setPickedOrder(e.target.value)}
            hint={noRentalList ? 'Chưa tải được đơn. Xe đang cho thuê thì đơn được gắn khi gửi.' : order ? `Thuê từ ${formatDateTime(order.pickupAt)} đến ${formatDateTime(order.returnAt)}.${order.returnedByName ? ` Người trả xe: ${order.returnedByName}.` : ''}` : 'Chỉ chọn đơn đã nhận lại khi sự cố thuộc lượt thuê đó.'}>
            {renting ? null : <option value="">Không gắn đơn</option>}
            {orderId !== '' && !rentals.data?.some((o) => o.id === orderId) ? <option value={orderId}>Đơn đã chọn sẵn</option> : null}
            {(rentals.data ?? []).map((o) => (
              <option key={o.id} value={o.id}>{o.customerName ?? 'Khách'} · {statusPresentation('RentalOrder', o.status).label} · trả {formatDateTime(o.returnAt)}</option>
            ))}
          </Select>
        ) : null}
        <Select label="Loại sự cố" value={type} onChange={(e) => setType(e.target.value)} error={errors.type}>
          {CUSTOMER_INCIDENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </Select>
        <TextArea label="Mô tả" required value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description ?? (description !== '' && description.trim().length < 5 ? 'Nhập ít nhất 5 ký tự.' : undefined)} />
        <PhotoPicker label="Ảnh bằng chứng" items={pickerItems} max={MAX_PHOTOS} onAdd={(f) => void addPhotos(f)} onRemove={(pid) => { photos.remove(pid); if (queuedPhotos.some((q) => q.ref.$upload === pid)) void opsQueue.discardUpload(pid); setQueuedPhotos((l) => l.filter((q) => q.ref.$upload !== pid)); }} onRetry={photos.retry} error={errors.photoFileIds} />
        <Checkbox label={online ? 'Tạm giữ xe' : 'Tạm giữ xe (cần kết nối mạng)'} checked={hold && online} disabled={!vehicleId || !online} onChange={(e) => setHold(e.target.checked)} />
      </section>
      {hold ? <Banner tone="warning">Xe chuyển ngưng khai thác cho đến khi có quyết định.</Banner> : null}
      <BottomActionBar>
        <Button size="lg" disabled={!valid} loading={create.isPending || saveOffline.isPending} loadingLabel="Đang ghi nhận..." onClick={() => (online ? create.mutate() : saveOffline.mutate())}>{online ? 'Ghi nhận sự cố' : 'Lưu, gửi khi có mạng'}</Button>
      </BottomActionBar>
    </div>
  );
}
