import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { describeProblem, formatDateTime, formatMoney, incidentDescription, incidentTypeLabel } from '@vehicleops/domain';
import { Banner, BottomActionBar, Button, ConfirmDialog, EmptyState, NotFoundPage, PhotoPicker, SkeletonList, StatusBadge, TextArea } from '@vehicleops/ui';
import { CircleCheck } from 'lucide-react';
import { api } from '../api/client';
import type { Incident } from '../api/types';
import { MAX_PHOTOS, fieldErrorsOf, isConnectionProblem } from '../lib';
import { usePhotoUploads } from '../photos';

/** Khách chỉ thấy trạng thái đơn giản, không thấy các bước duyệt nội bộ. */
function customerStatus(status: string): { label: string; tone: 'neutral' | 'active' | 'good' | 'attention' | 'waiting' } {
  if (status === 'PROCESSED') return { label: 'Đã có kết quả', tone: 'active' };
  if (status === 'DISPUTED') return { label: 'Đang khiếu nại', tone: 'attention' };
  if (status === 'CLOSED') return { label: 'Đã đóng', tone: 'good' };
  return { label: 'Đang xử lý', tone: 'waiting' };
}

/** KH-13 Kết quả sự cố, khiếu nại (a đến g). */
export function IncidentPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['incidents', id],
    queryFn: async () => {
      const res = await api.get<Incident>(`/incidents/${id}`);
      return { incident: res.data, etag: res.etag };
    },
  });
  const photos = usePhotoUploads('INCIDENT_PHOTO');
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [banner, setBanner] = useState<{ tone: 'attention' | 'warning'; text: string } | null>(null);
  const [pending, setPending] = useState<'dispute' | 'accept' | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [confirmAccept, setConfirmAccept] = useState(false);

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) {
    if (query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 403)) {
      return <NotFoundPage action={<Link to="/don" className="btn btn--primary btn--md">Về Đơn của tôi</Link>} />;
    }
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }

  const { incident, etag } = query.data;
  const status = customerStatus(incident.status);
  const reload = () => queryClient.invalidateQueries({ queryKey: ['incidents', id] });

  function handle(e: unknown) {
    if (isConnectionProblem(e)) setBanner({ tone: 'warning', text: 'Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng. Nội dung bạn nhập vẫn được giữ.' });
    else if (e instanceof ApiError && e.status === 400) setReasonError(fieldErrorsOf(e).reason);
    else if (e instanceof ApiError) {
      setBanner({ tone: 'attention', text: e.fieldErrors.some((f) => f.code === 'DISPUTE_WINDOW_EXPIRED') ? 'Đã hết hạn khiếu nại kết quả này.' : describeProblem({ status: e.status, ...(e.code && { code: e.code }) }).message });
      if (e.status === 412 || e.status === 409 || e.status === 422) void reload();
    } else throw e;
  }

  async function sendDispute() {
    setBanner(null);
    setReasonError(undefined);
    if (reason.trim().length < 5) return setReasonError('Hãy nêu lý do khiếu nại (ít nhất 5 ký tự).');
    if (photos.busy) return setReasonError('Vui lòng chờ ảnh tải lên xong.');
    setPending('dispute');
    try {
      await api.post(`/incidents/${id}/disputes`, { ...(etag && { ifMatch: etag }), body: { reason: reason.trim(), photoFileIds: photos.fileIds } });
      setSubmitted(true);
      setDisputing(false);
      await reload();
    } catch (e) {
      handle(e);
    } finally {
      setPending(null);
    }
  }

  async function accept() {
    setBanner(null);
    setPending('accept');
    try {
      await api.post(`/incidents/${id}/accept`, { ...(etag && { ifMatch: etag }) });
      setConfirmAccept(false);
      await reload();
    } catch (e) {
      setConfirmAccept(false);
      handle(e);
    } finally {
      setPending(null);
    }
  }

  const resolved = incident.dispute?.status === 'RESOLVED';
  if (submitted && !resolved) {
    return <EmptyState icon={CircleCheck} title="Đã tiếp nhận khiếu nại" body="Quản lý sẽ xem xét và thông báo kết quả cho bạn." action={<Link to="/don" className="btn btn--primary btn--md">Về Đơn của tôi</Link>} />;
  }

  const expired = incident.status === 'PROCESSED' && incident.canDispute === false && !incident.dispute;

  return (
    <div className="stack page-narrow">
      <Link to="/don" className="link">← Đơn của tôi</Link>
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Sự cố {incident.id}</h1>
        <StatusBadge tone={status.tone} label={status.label} />
      </div>
      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}
      <section className="card stack" aria-label="Thông tin sự cố">
        <dl className="kv">
          <dt>Loại</dt><dd>{incidentTypeLabel(incident.type)}</dd>
          <dt>Ghi nhận lúc</dt><dd>{formatDateTime(incident.createdAt)}</dd>
          <dt>Mô tả</dt><dd>{incidentDescription(incident.description)}</dd>
        </dl>
      </section>
      {incident.result ? (
        <section className="card stack" aria-label="Kết quả xử lý">
          <h2 className="text-title" style={{ margin: 0 }}>Kết quả xử lý</h2>
          {!resolved && incident.result.message ? <p style={{ margin: 0 }}>{incident.result.message}</p> : null}
          <dl className="kv">
            <dt>Khoản khấu trừ</dt><dd>{formatMoney(incident.result.deductionAmount)}</dd>
            {incident.disputeDeadlineAt && incident.status === 'PROCESSED' ? (<><dt>Hạn khiếu nại</dt><dd>{formatDateTime(incident.disputeDeadlineAt)}</dd></>) : null}
          </dl>
        </section>
      ) : incident.status === 'PROCESSED' ? (
        <Banner tone="good">Sự cố đã được xử lý. Vui lòng xem thông báo kết quả.</Banner>
      ) : incident.status !== 'CLOSED' ? (
        <Banner tone="waiting">Cơ sở đang xử lý sự cố của bạn. Bạn sẽ nhận thông báo khi có kết quả.</Banner>
      ) : null}
      {incident.dispute ? (
        <section className="card stack" aria-label="Khiếu nại">
          <h2 className="text-title" style={{ margin: 0 }}>Khiếu nại của bạn</h2>
          <p style={{ margin: 0 }}>{incident.dispute.reason}</p>
          {resolved && incident.result?.message ? (
            <details>
              <summary>Thông báo ban đầu trước khiếu nại</summary>
              <p>{incident.result.message}</p>
            </details>
          ) : null}
          {resolved ? (
            <Banner tone="good">Kết quả khiếu nại: {incident.dispute.response ?? 'Quản lý đã giải quyết khiếu nại.'}</Banner>
          ) : (
            <Banner tone="waiting">Khiếu nại đang được xem xét.</Banner>
          )}
        </section>
      ) : null}
      {expired ? <Banner tone="warning">Đã hết hạn khiếu nại kết quả này.</Banner> : null}

      {disputing ? (
        <section className="card stack" aria-label="Gửi khiếu nại">
          <h2 className="text-title" style={{ margin: 0 }}>Gửi khiếu nại</h2>
          <TextArea label="Lý do khiếu nại" value={reason} onChange={(e) => setReason(e.target.value)} error={reasonError} required />
          <PhotoPicker label="Ảnh đính kèm (không bắt buộc)" items={photos.items} max={MAX_PHOTOS} onAdd={photos.add} onRemove={photos.remove} onRetry={photos.retry} />
          <BottomActionBar>
            <Button kind="secondary" size="lg" onClick={() => setDisputing(false)}>Hủy</Button>
            <Button size="lg" loading={pending === 'dispute'} loadingLabel="Đang gửi..." onClick={() => void sendDispute()}>Gửi khiếu nại</Button>
          </BottomActionBar>
        </section>
      ) : incident.status === 'PROCESSED' && (incident.canAccept || incident.canDispute) ? (
        <BottomActionBar note={incident.canDispute ? 'Mỗi kết quả chỉ khiếu nại được một lần.' : undefined}>
          {incident.canDispute ? <Button kind="secondary" size="lg" onClick={() => setDisputing(true)}>Khiếu nại</Button> : null}
          {incident.canAccept ? <Button size="lg" onClick={() => setConfirmAccept(true)}>Chấp nhận</Button> : null}
        </BottomActionBar>
      ) : null}
      {confirmAccept ? (
        <ConfirmDialog title="Chấp nhận kết quả?" confirmLabel="Chấp nhận" pending={pending === 'accept'} onConfirm={() => void accept()} onCancel={() => setConfirmAccept(false)}>
          Sau khi chấp nhận, sự cố được đóng và bạn không khiếu nại được nữa.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
