import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, ConfirmDialog, PhotoPicker, Select, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { usePhotoUploads } from '../photos';
import { useOrder } from '../queries';

const LICENSE_CLASSES = ['A1', 'A', 'B1', 'B', 'C1', 'C', 'D1', 'D2', 'D', 'A2', 'B2'];
// Hạng mô tô không có thời hạn.
const UNLIMITED_CLASSES = ['A1', 'A', 'A2'];

/**
 * TN-06 Giao xe: giấy tờ. Giấy tờ luôn được xác minh trực tiếp tại quầy, kể cả đơn đặt trực tuyến.
 * Chụp CCCD và GPLX, ghi số, hạng, hạn GPLX; ảnh tải lên ngay nên cần mạng. Không đạt (b) thì chụp lại hoặc hủy đơn.
 * Nhân viên chỉ xác nhận khớp người; đủ tuổi và đúng hạng do máy chủ tính.
 */
export function DocumentsPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useOrder(id);
  const modelId = query.data?.order.vehicleModelId;
  const model = useQuery({
    queryKey: ['license-requirement', modelId],
    enabled: !!modelId && query.data?.order.rentalFeeDue !== undefined,
    queryFn: async () => (await internalApi.get<{ requiredLicenseClass: string }>('/vehicle-models/' + modelId)).data,
  });
  const licenseRequired = model.data?.requiredLicenseClass !== 'NONE';
  const online = useOnlineNow();
  const cccdFront = usePhotoUploads('IDENTITY_DOCUMENT');
  const cccdBack = usePhotoUploads('IDENTITY_DOCUMENT');
  const gplx = usePhotoUploads('IDENTITY_DOCUMENT');
  const [expiresAt, setExpiresAt] = useState('');
  const [cccdNumber, setCccdNumber] = useState('');
  const [gplxNumber, setGplxNumber] = useState('');
  const [licenseClass, setLicenseClass] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  // Ô ngày sinh chỉ hiện khi máy chủ báo hồ sơ chưa có.
  const [needsDob, setNeedsDob] = useState(false);
  const [match, setMatch] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      const customerId = query.data?.order.customerId ?? '';
      const base = `/customer-accounts/${customerId}/identity-documents`;
      const common = { rentalOrderId: id, identityMatch: match, ...(dateOfBirth && { dateOfBirth }) };
      await internalApi.post(base, { body: { ...common, type: 'CCCD', docNumber: cccdNumber.trim(), frontFileId: cccdFront.fileIds[0], ...(cccdBack.fileIds[0] && { backFileId: cccdBack.fileIds[0] }) } });
      if (licenseRequired) await internalApi.post(base, { body: { ...common, type: 'GPLX', docNumber: gplxNumber.trim(), licenseClass, frontFileId: gplx.fileIds[0], ...(expiresAt && { expiresAt: new Date(`${expiresAt}T23:59:59+07:00`).toISOString() }) } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orders', id] });
      if (query.data?.order.rentalFeeDue !== undefined) {
        navigate('/don/' + id + '/giao-xe/kiem-tra');
      } else {
        navigate('/bien-ban/' + crypto.randomUUID() + '?don=' + id + '&loai=HANDOVER', { state: { fresh: true } });
      }
    },
    onError: (error) => {
      if (fieldErrorsOf(error).dateOfBirth) setNeedsDob(true);
    },
  });
  const cancel = useMutation({
    mutationFn: () => internalApi.post(`/rental-orders/${id}/cancel`, { ...(query.data?.etag && { ifMatch: query.data.etag }), body: { reason: 'Giấy tờ không đạt' } }),
    onSuccess: () => navigate('/viec-hom-nay'),
    onSettled: () => setCancelling(false),
  });

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;

  if (model.isLoading) return <SkeletonList rows={3} />;
  if (model.isError) return <ErrorBanner error={model.error} onRetry={() => void model.refetch()} />;
  const errors = fieldErrorsOf(save.error);
  const ready = cccdFront.fileIds.length === 1 && cccdNumber.trim() !== ''
    && (!licenseRequired || (gplx.fileIds.length === 1 && gplxNumber.trim() !== '' && licenseClass !== ''
      && (expiresAt !== '' || UNLIMITED_CLASSES.includes(licenseClass)))) && (!needsDob || dateOfBirth !== '') && match
    && !cccdFront.busy && !cccdBack.busy && !gplx.busy;
  const reset = () => { setRejected(false); setMatch(false); };

  return (
    <div className="stack">
      <Link to={`/don/${id}/giao-xe/kiem-tra`} className="link">← Kiểm tra trước giao xe</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Giấy tờ của khách</h1>
      {!online ? <Banner tone="warning">Cần kết nối mạng để tải ảnh giấy tờ.</Banner> : null}
      <ErrorBanner error={save.error && Object.keys(errors).length === 0 ? save.error : null} onReload={() => void query.refetch()} onRetry={() => save.mutate()} />
      <ErrorBanner error={cancel.error} onReload={() => void query.refetch()} />
      {rejected ? (
        <Banner tone="attention" action={<div className="row"><Button kind="secondary" onClick={reset}>Chụp lại</Button><Button kind="danger" onClick={() => setCancelling(true)}>Hủy đơn</Button></div>}>
          Giấy tờ không đạt. Chụp lại giấy tờ hoặc hủy đơn.
        </Banner>
      ) : null}

      <section className="card stack">
        <PhotoPicker label="CCCD, mặt trước" items={cccdFront.items} max={1} onAdd={cccdFront.add} onRemove={cccdFront.remove} onRetry={cccdFront.retry} error={errors.frontFileId} />
        <PhotoPicker label="CCCD, mặt sau (không bắt buộc)" items={cccdBack.items} max={1} onAdd={cccdBack.add} onRemove={cccdBack.remove} onRetry={cccdBack.retry} />
        {licenseRequired ? <PhotoPicker label="GPLX, mặt trước" items={gplx.items} max={1} onAdd={gplx.add} onRemove={gplx.remove} onRetry={gplx.retry} /> : null}
        <TextInput label="Số CCCD" required value={cccdNumber} onChange={(e) => setCccdNumber(e.target.value)} error={errors.docNumber} />
        {licenseRequired ? <>
        <TextInput label="Số GPLX" required value={gplxNumber} onChange={(e) => setGplxNumber(e.target.value)} />
        <Select label="Hạng GPLX" required value={licenseClass} onChange={(e) => setLicenseClass(e.target.value)} error={errors.licenseClass}>
          <option value="">Chọn hạng</option>
          {LICENSE_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <TextInput label="Hạn GPLX" type="date" required={!UNLIMITED_CLASSES.includes(licenseClass)} value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} error={errors.expiresAt} />
        </> : <p>Mẫu xe này không yêu cầu giấy phép lái xe.</p>}
        {needsDob ? <TextInput label="Ngày sinh" type="date" required value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} error={errors.dateOfBirth} hint="Hồ sơ khách chưa có ngày sinh." /> : null}
      </section>

      <section className="card stack" aria-label="Danh sách kiểm">
        <Checkbox label="CCCD khớp với người nhận xe" checked={match} onChange={(e) => setMatch(e.target.checked)} />
        <div><Button kind="ghost" onClick={() => setRejected(true)}>Giấy tờ không đạt</Button></div>
      </section>

      <BottomActionBar>
        <Button size="lg" disabled={!ready || !online || rejected} loading={save.isPending} loadingLabel="Đang lưu giấy tờ..." onClick={() => save.mutate()}>{query.data?.order.rentalFeeDue !== undefined ? 'Tiếp: kiểm tra trước giao xe' : 'Tiếp: lập biên bản'}</Button>
      </BottomActionBar>

      {cancelling ? (
        <ConfirmDialog title="Hủy đơn?" kind="danger" confirmLabel="Hủy đơn" pending={cancel.isPending} onConfirm={() => cancel.mutate()} onCancel={() => setCancelling(false)}>
          Đơn {id} sẽ bị hủy vì giấy tờ không đạt; tiền cọc xử lý theo chính sách hủy hiện hành.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
