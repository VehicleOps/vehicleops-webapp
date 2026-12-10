import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, ConfirmDialog, PhotoPicker, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { usePhotoUploads } from '../photos';
import { useOrder } from '../queries';

/**
 * TN-06 Giao xe: giấy tờ. Giấy tờ luôn được xác minh trực tiếp tại quầy, kể cả đơn đặt trực tuyến.
 * Chụp CCCD và GPLX, ghi hạn GPLX; ảnh tải lên ngay nên cần mạng. Không đạt (b) thì chụp lại hoặc hủy đơn.
 */
export function DocumentsPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useOrder(id);
  const online = useOnlineNow();
  const cccdFront = usePhotoUploads('IDENTITY_DOCUMENT');
  const cccdBack = usePhotoUploads('IDENTITY_DOCUMENT');
  const gplx = usePhotoUploads('IDENTITY_DOCUMENT');
  const [expiresAt, setExpiresAt] = useState('');
  const [checks, setChecks] = useState({ match: false, valid: false, klass: false });
  const [rejected, setRejected] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      const customerId = query.data?.order.customerId ?? '';
      const base = `/customer-accounts/${customerId}/identity-documents`;
      await internalApi.post(base, { body: { type: 'CCCD', frontFileId: cccdFront.fileIds[0], ...(cccdBack.fileIds[0] && { backFileId: cccdBack.fileIds[0] }), rentalOrderId: id } });
      await internalApi.post(base, { body: { type: 'GPLX', frontFileId: gplx.fileIds[0], expiresAt: new Date(`${expiresAt}T23:59:59+07:00`).toISOString(), rentalOrderId: id } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orders', id] });
      navigate(`/bien-ban/INSP-${crypto.randomUUID().slice(0, 8)}?don=${id}&loai=HANDOVER`);
    },
  });
  const cancel = useMutation({
    mutationFn: () => internalApi.post(`/rental-orders/${id}/cancel`, { ...(query.data?.etag && { ifMatch: query.data.etag }), body: { reason: 'Giấy tờ không đạt' } }),
    onSuccess: () => navigate('/viec-hom-nay'),
    onSettled: () => setCancelling(false),
  });

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;

  const errors = fieldErrorsOf(save.error);
  const ready = cccdFront.fileIds.length === 1 && gplx.fileIds.length === 1 && expiresAt !== '' && checks.match && checks.valid && checks.klass
    && !cccdFront.busy && !cccdBack.busy && !gplx.busy;
  const reset = () => { setRejected(false); setChecks({ match: false, valid: false, klass: false }); };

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
        <PhotoPicker label="GPLX, mặt trước" items={gplx.items} max={1} onAdd={gplx.add} onRemove={gplx.remove} onRetry={gplx.retry} />
        <TextInput label="Hạn GPLX" type="date" required value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} error={errors.expiresAt} />
      </section>

      <section className="card stack" aria-label="Danh sách kiểm">
        <Checkbox label="CCCD khớp với người nhận xe" checked={checks.match} onChange={(e) => setChecks({ ...checks, match: e.target.checked })} />
        <Checkbox label="GPLX còn hạn" checked={checks.valid} onChange={(e) => setChecks({ ...checks, valid: e.target.checked })} />
        <Checkbox label="GPLX đúng hạng xe thuê" checked={checks.klass} onChange={(e) => setChecks({ ...checks, klass: e.target.checked })} />
        <div><Button kind="ghost" onClick={() => setRejected(true)}>Giấy tờ không đạt</Button></div>
      </section>

      <BottomActionBar>
        <Button size="lg" disabled={!ready || !online || rejected} loading={save.isPending} loadingLabel="Đang lưu giấy tờ..." onClick={() => save.mutate()}>Tiếp: lập biên bản</Button>
      </BottomActionBar>

      {cancelling ? (
        <ConfirmDialog title="Hủy đơn?" kind="danger" confirmLabel="Hủy đơn" pending={cancel.isPending} onConfirm={() => cancel.mutate()} onCancel={() => setCancelling(false)}>
          Đơn {id} sẽ bị hủy vì giấy tờ không đạt; tiền cọc xử lý theo chính sách hủy hiện hành.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
