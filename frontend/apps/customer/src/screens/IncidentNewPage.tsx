import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, newIdempotencyKey } from '@vehicleops/api-client';
import { CUSTOMER_INCIDENT_TYPES, describeProblem, guardLabel } from '@vehicleops/domain';
import { Banner, BottomActionBar, Button, EmptyState, PhotoPicker, Select, SkeletonList, TextArea } from '@vehicleops/ui';
import { CircleCheck } from 'lucide-react';
import { api } from '../api/client';
import type { Incident } from '../api/types';
import { MAX_PHOTOS, fieldErrorsOf, guardCodes, canReportIncident, isConnectionProblem } from '../lib';
import { usePhotoUploads } from '../photos';
import { useOrder } from '../queries';

/** KH-16 Gửi sự cố: a soạn, b đã tiếp nhận, c mất kết nối (giữ nội dung). */
export function IncidentNewPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const orderQuery = useOrder(id);
  const photos = usePhotoUploads('INCIDENT_PHOTO');
  const [type, setType] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ tone: 'attention' | 'warning'; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  // Cùng nội dung gửi lại dùng cùng khoá để không tạo sự cố trùng (Mục 11.3).
  const [key] = useState(newIdempotencyKey);

  if (orderQuery.isPending) return <SkeletonList rows={3} />;
  if (orderQuery.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void orderQuery.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }
  const { order } = orderQuery.data;

  if (created) {
    return (
      <EmptyState
        icon={CircleCheck}
        title="Đã tiếp nhận sự cố"
        body={`Mã sự cố ${created}. Chi nhánh sẽ liên hệ với bạn sớm nhất có thể.`}
        action={<Link to="/don" className="btn btn--primary btn--md">Về Đơn của tôi</Link>}
      />
    );
  }
  if (!canReportIncident(order.status)) {
    return <Banner tone="attention">Chỉ báo được sự cố khi đang thuê xe.</Banner>;
  }

  async function submit() {
    setBanner(null);
    const found: Record<string, string> = {};
    if (!type) found.type = 'Hãy chọn loại sự cố.';
    if (description.trim().length < 5) found.description = 'Hãy mô tả sự cố, gồm cả nơi xảy ra (ít nhất 5 ký tự).';
    if (photos.busy) found.photos = 'Vui lòng chờ ảnh tải lên xong.';
    if (photos.hasFailed) found.photos = 'Có ảnh tải lên lỗi. Hãy thử lại hoặc xóa ảnh đó.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    try {
      const res = await api.post<Incident>('/incidents', {
        idempotencyKey: key,
        body: { rentalOrderId: id, type, description: description.trim(), photoFileIds: photos.fileIds },
      });
      setCreated(res.data.id);
    } catch (e) {
      if (isConnectionProblem(e)) setBanner({ tone: 'warning', text: 'Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng. Nội dung bạn nhập vẫn được giữ.' });
      else if (e instanceof ApiError && e.status === 400) setErrors(fieldErrorsOf(e));
      else if (e instanceof ApiError) {
        const codes = guardCodes(e);
        setBanner({ tone: 'attention', text: codes.includes('ORDER_NOT_ACTIVE') ? 'Chỉ báo được sự cố khi đang thuê xe.' : codes.length ? codes.map(guardLabel).join(', ') : describeProblem({ status: e.status, ...(e.code && { code: e.code }) }).message });
      } else throw e;
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="stack page-narrow">
      <Link to="/don" className="link">← Đơn của tôi</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Báo sự cố</h1>
      {banner ? <Banner tone={banner.tone} action={banner.tone === 'warning' ? <Button kind="secondary" onClick={() => void submit()}>Thử lại</Button> : undefined}>{banner.text}</Banner> : null}
      <p className="text-muted" style={{ margin: 0 }}>Đơn {order.id}{order.vehicle?.plate ? ` · Biển số ${order.vehicle.plate}` : ''}</p>
      <Select label="Loại sự cố" value={type} onChange={(e) => setType(e.target.value)} error={errors.type} required>
        <option value="">Chọn loại sự cố</option>
        {CUSTOMER_INCIDENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
      </Select>
      <TextArea label="Mô tả" value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description} hint="Ghi rõ chuyện gì đã xảy ra và nơi xảy ra." required />
      <PhotoPicker label="Ảnh (không bắt buộc)" items={photos.items} max={MAX_PHOTOS} onAdd={photos.add} onRemove={photos.remove} onRetry={photos.retry} error={errors.photos ?? errors.photoFileIds} />
      <BottomActionBar>
        <Button kind="secondary" size="lg" onClick={() => navigate('/don')}>Hủy</Button>
        <Button size="lg" loading={pending} loadingLabel="Đang gửi..." onClick={() => void submit()}>Gửi sự cố</Button>
      </BottomActionBar>
    </div>
  );
}
