import { Fragment, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, ConfirmDialog, SignaturePad, SkeletonList, TextArea } from '@vehicleops/ui';
import type { SignaturePadHandle } from '@vehicleops/ui';
import { inspectionItemLabel } from '@vehicleops/domain';
import { InspectionPhotos } from './InspectionPhotos';
import { ErrorBanner } from '../ErrorBanner';
import { GROUPS, GROUP_LABEL } from '../inspection';
import type { Group } from '../inspection';
import { useOnlineNow } from '../lib';
import { uploadFile } from '../upload';

interface Section { items?: { code: string; condition: string; note?: string }[]; odo?: number; energyLevel?: number; photoFileIds?: string[] }
interface InspectionView { id: string; type: 'PICKUP' | 'HANDOVER' | 'RETURN'; handoverVehicle?: string | null; allowedActions?: string[]; escalated?: boolean; status: string; groups: string[]; sections: Record<string, Section>; objection: { reason: string } | null }
interface Diff { differences: { group: string; code: string; before: string; after: string; note: string | null }[]; odoDelta: number | null }

const COND: Record<string, string> = { OK: 'Bình thường', DAMAGED: 'Hư hỏng' };

type Outcome = 'confirmed' | 'disputed' | 'escalated' | null;

/**
 * TN-03 Khách xác nhận biên bản trên thiết bị của NVVH (chế độ "trao máy cho khách").
 * a/b: xem và xác nhận (nhận lại có bảng đối chiếu); c: đã bàn giao; d: khách không đồng ý; e: đã báo quản lý.
 * Cần kết nối mạng (Mục 11.4). Chữ ký vẽ tay là chữ ký điện tử; tệp chữ ký gửi kèm lệnh xác nhận.
 */
export function CustomerConfirmPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const orderId = params.get('don') ?? '';
  const navigate = useNavigate();
  const client = useQueryClient();
  const online = useOnlineNow();
  const signed = useRef<{ id: string; etag?: string | null; fileId: string; key: string } | null>(null);
  const pad = useRef<SignaturePadHandle>(null);
  const [inked, setInked] = useState(false);
  const [seen, setSeen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  const insp = useQuery({
    queryKey: ['inspections', id],
    queryFn: async () => {
      const res = await internalApi.get<InspectionView>(`/inspections/${id}`);
      return { view: res.data, etag: res.etag };
    },
  });
  const isReturn = insp.data?.view.type === 'RETURN';
  const diff = useQuery({
    queryKey: ['inspections', id, 'diff'],
    enabled: isReturn,
    queryFn: async () => (await internalApi.get<Diff>(`/inspections/${id}/diff`)).data,
  });

  const confirm = useMutation({
    mutationFn: async () => {
      const etag = insp.data?.etag;
      if (!signed.current || signed.current.id !== id || signed.current.etag !== etag) {
        const blob = await pad.current?.toBlob();
        if (!blob) throw new Error('NO_SIGNATURE');
        signed.current = { id, etag, fileId: await uploadFile(blob, 'SIGNATURE'), key: newIdempotencyKey() };
      }
      return internalApi.post(`/inspections/${id}/confirm`, {
        ...(insp.data?.etag && { ifMatch: insp.data.etag }),
        idempotencyKey: signed.current.key,
        body: { customerAcknowledged: true, customerSignatureFileId: signed.current.fileId },
      });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['orders', orderId] });
      void client.invalidateQueries({ queryKey: ['work-queue'] });
      // Nhận lại: chuyển sang kết quả đối chiếu (TN-13); bàn giao: báo đã giao xe (TN-03c).
      if (isReturn) navigate(`/don/${orderId}/doi-chieu?bb=${id}`);
      else setOutcome('confirmed');
    },
  });
  const dispute = useMutation({
    mutationFn: () => internalApi.post(`/inspections/${id}/dispute`, { ...(insp.data?.etag && { ifMatch: insp.data.etag }), body: { reason: reason.trim() } }),
    onSuccess: () => {
      setRejecting(false);
      setOutcome('disputed');
    },
  });
  const escalate = useMutation({
    mutationFn: async () => {
      const fresh = await internalApi.get<InspectionView>(`/inspections/${id}`);
      return internalApi.post(`/inspections/${id}/escalate`, { ...(fresh.etag && { ifMatch: fresh.etag }) });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['inspections', id] });
      setOutcome('escalated');
    },
  });

  if (insp.isPending) return <SkeletonList rows={5} />;
  if (insp.isError) return <ErrorBanner error={insp.error} onRetry={() => void insp.refetch()} />;
  const view = insp.data.view;

  if (outcome === 'confirmed') {
    return (
      <div className="stack">
        <Banner tone="good">{isReturn ? 'Khách đã xác nhận biên bản nhận lại.' : `Đã bàn giao xe. Đơn ${orderId} chuyển sang đang thuê.`}</Banner>
        <BottomActionBar><Button size="lg" onClick={() => navigate('/viec-hom-nay')}>Về việc hôm nay</Button></BottomActionBar>
      </div>
    );
  }
  if (outcome === 'escalated') {
    return (
      <div className="stack">
        <Banner tone="waiting">Đã báo quản lý, chờ quyết định về biên bản này.</Banner>
        <BottomActionBar><Button size="lg" onClick={() => navigate('/viec-hom-nay')}>Về việc hôm nay</Button></BottomActionBar>
      </div>
    );
  }
  if (outcome === 'disputed') {
    return (
      <div className="stack">
        <Banner tone="attention">Khách không đồng ý biên bản. Chỉnh lại biên bản cùng khách hoặc báo quản lý.</Banner>
        <ErrorBanner error={escalate.error} onRetry={() => escalate.mutate()} />
        <BottomActionBar>
          <Button kind="secondary" onClick={() => navigate(`/bien-ban/${id}?don=${orderId}&loai=${view.type}`)}>Chỉnh lại biên bản</Button>
          <Button size="lg" loading={escalate.isPending} loadingLabel="Đang báo..." disabled={!online} onClick={() => escalate.mutate()}>Báo quản lý</Button>
        </BottomActionBar>
      </div>
    );
  }

  const canConfirm = inked && seen && online && (view.allowedActions?.includes('confirm') ?? true);
  const canDispute = !view.escalated && (view.allowedActions?.includes('dispute') ?? true);
  return (
    <div className="stack" style={{ fontSize: 16 }}>
      <Link to={`/bien-ban/${id}?don=${orderId}&loai=${view.type}`} className="link">← Quay lại biên bản</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>{isReturn ? 'Khách xác nhận biên bản nhận lại' : 'Khách xác nhận biên bản bàn giao'}</h1>
      <Banner tone="info">Trao máy cho khách. Khách xem từng nhóm thông tin, ký tên rồi chọn đồng ý hoặc không đồng ý.</Banner>
      {!online ? <Banner tone="warning">Cần kết nối mạng để khách xác nhận.</Banner> : null}
      <ErrorBanner error={confirm.error instanceof Error && confirm.error.message === 'NO_SIGNATURE' ? null : confirm.error} onReload={() => void insp.refetch()} onRetry={() => { if (canConfirm && !confirm.isPending) confirm.mutate(); }} />
      {confirm.error instanceof Error && confirm.error.message === 'NO_SIGNATURE' ? <Banner tone="warning">Không lấy được chữ ký. Hãy ký lại.</Banner> : null}
      <ErrorBanner error={dispute.error} onReload={() => void insp.refetch()} />

      {isReturn ? (
        <section className="card stack" aria-label="So sánh với biên bản bàn giao">
          <h2 className="text-h2" style={{ margin: 0 }}>So sánh với biên bản bàn giao</h2>
          {diff.isPending ? <SkeletonList rows={2} /> : diff.isError ? <ErrorBanner error={diff.error} onRetry={() => void diff.refetch()} /> : diff.data.differences.length === 0 ? (
            <p style={{ margin: 0 }}>Không phát hiện khác biệt.</p>
          ) : (
            <table className="diff-table">
              <thead><tr><th>Mục</th><th>Lúc giao</th><th>Lúc nhận lại</th></tr></thead>
              <tbody>
                {diff.data.differences.map((d) => (
                  <tr key={`${d.group}-${d.code}`} className="diff-table__changed">
                    <td>{GROUP_LABEL[d.group as Group] ?? d.group} · {inspectionItemLabel(d.code)}</td><td>{COND[d.before] ?? d.before}</td><td>{COND[d.after] ?? d.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : null}

      <section className="stack" aria-label="Nội dung biên bản">
        {GROUPS.map((g) => {
          const s = view.sections[g];
          return (
            <div key={g} className="card stack" style={{ gap: 'var(--space-2)' }}>
              <h2 className="text-title" style={{ margin: 0 }}>{GROUP_LABEL[g]}</h2>
              {!s ? <p className="text-muted" style={{ margin: 0 }}>Chưa có dữ liệu</p> : (
                <dl className="kv">
                  {s.odo !== undefined ? <><dt>Số km</dt><dd>{s.odo}</dd></> : null}
                  {s.energyLevel !== undefined ? <><dt>Mức nhiên liệu hoặc pin</dt><dd>{s.energyLevel}%</dd></> : null}
                  {(s.items ?? []).map((it) => <Fragment key={it.code}><dt>{inspectionItemLabel(it.code)}</dt><dd>{COND[it.condition] ?? it.condition}{it.note ? `: ${it.note}` : ''}</dd></Fragment>)}
                  <dt>Ảnh</dt><dd><InspectionPhotos ids={s.photoFileIds ?? []} label={GROUP_LABEL[g]} /></dd>
                </dl>
              )}
            </div>
          );
        })}
      </section>

      {view.handoverVehicle ? <Banner tone="info">Xe bàn giao · {view.handoverVehicle}</Banner> : null}
      {view.escalated ? <Banner tone="waiting">Đã báo quản lý, đang chờ quyết định.</Banner> : null}
      <div onPointerDownCapture={() => { signed.current = null; }} inert={confirm.isPending}>
        <SignaturePad ref={pad} onInkChange={(value) => { if (!value) signed.current = null; setInked(value); }} />
      </div>
      <Checkbox label="Tôi đã xem toàn bộ biên bản và ảnh" checked={seen} onChange={(e) => setSeen(e.target.checked)} />

      <BottomActionBar>
        {canDispute ? <Button kind="secondary" onClick={() => setRejecting(true)} disabled={!online || confirm.isPending}>Không đồng ý</Button> : null}
        <Button size="lg" disabled={!canConfirm} loading={confirm.isPending} loadingLabel="Đang chốt..." onClick={() => confirm.mutate()}>Đồng ý, chốt biên bản</Button>
      </BottomActionBar>

      {rejecting && canDispute ? (
        <ConfirmDialog title="Khách không đồng ý biên bản?" confirmLabel="Ghi nhận không đồng ý" kind="danger" pending={dispute.isPending}
          onConfirm={() => (reason.trim().length >= 3 ? dispute.mutate() : undefined)} onCancel={() => setRejecting(false)}>
          <TextArea label="Lý do không đồng ý" required value={reason} onChange={(e) => setReason(e.target.value)} hint="Bắt buộc, ít nhất 3 ký tự" />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
