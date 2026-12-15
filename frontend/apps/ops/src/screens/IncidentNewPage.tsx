import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CUSTOMER_INCIDENT_TYPES } from '@vehicleops/domain';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, compressImage, PhotoPicker, Select, TextArea, TextInput } from '@vehicleops/ui';
import type { PhotoItem } from '@vehicleops/ui';
import type { UploadRef } from '@vehicleops/offline';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { opsQueue, useQueuedCommands } from '../offline';
import { usePhotoUploads } from '../photos';
import type { Incident, Vehicle } from '../types';

const MAX_PHOTOS = 6;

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
 * TN-16 Ghi nhận sự cố. Đối tượng là xe hoặc đơn (điền sẵn từ đường dẫn); có thể tạm giữ xe (xe sang ngưng khai thác).
 * Có mạng: tải ảnh và gửi ngay. Mất mạng: ảnh và lệnh ghi nhận lưu vào hàng đợi, gửi khi có mạng (Mục 11.4);
 * tạm giữ xe cần mạng vì phải biết mã sự cố trước.
 */
export function IncidentNewPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const photos = usePhotoUploads('INCIDENT_PHOTO');
  const [vehicleId, setVehicleId] = useState(params.get('xe') ?? '');
  const [orderId, setOrderId] = useState(params.get('don') ?? '');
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
  const target = vehicleId.trim() !== '' || orderId.trim() !== '';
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
        <TextInput label="Mã xe" value={vehicleId} onChange={(e) => setVehicleId(e.target.value.trim())} error={errors.vehicleId} />
        <TextInput label="Mã đơn thuê" value={orderId} onChange={(e) => setOrderId(e.target.value.trim())} error={errors.rentalOrderId} hint="Nhập mã xe hoặc mã đơn." />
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
