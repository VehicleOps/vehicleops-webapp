import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, Select, SkeletonList, StatusBadge, TextArea } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { FilePhotos } from '../FilePhotos';
import { useOnlineNow } from '../lib';
import type { AssignableUser, Handover } from '../types';

const KIND: Record<string, string> = { CASH: 'Tiền mặt', KEYS: 'Chìa khóa', VEHICLE: 'Xe', OTHER: 'Khác' };

/**
 * QT-05 Xử lý chênh lệch bàn giao ca (trạng thái có chênh lệch) và QT-13 Xử lý quá hạn ca (chưa ai tiếp nhận):
 * cùng một khung, QT-13 thêm chỉ định người tiếp nhận hoặc tự tiếp nhận.
 */
export function HandoverResolvePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const [resolution, setResolution] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [self, setSelf] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const handover = useQuery({
    queryKey: ['shift-handovers', 'one', id],
    queryFn: async () => { const r = await internalApi.get<Handover>(`/shift-handovers/${id}`); return { h: r.data, etag: r.etag }; },
  });
  const branchId = handover.data?.h.branchId;
  const staff = useQuery({
    queryKey: ['assignable-users', 'NVVH', branchId],
    enabled: handover.data?.h.status === 'ESCALATED',
    queryFn: async () => (await internalApi.get<{ items: AssignableUser[] }>('/assignable-users', { query: { role: 'NVVH', branchId: branchId! } })).data.items,
  });
  const resolve = useMutation({
    mutationFn: () => internalApi.post(`/shift-handovers/${id}/resolve`, {
      ...(handover.data?.etag && { ifMatch: handover.data.etag }),
      body: { resolution: resolution.trim(), ...(handover.data?.h.status === 'ESCALATED' && (self ? { selfAcknowledge: true } : { assigneeId })) },
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['shift-handovers'] });
      await queryClient.invalidateQueries({ queryKey: ['decision-inbox'] });
      setDone(handover.data?.h.status === 'ESCALATED' ? 'Đã chỉ định người tiếp nhận ca.' : 'Chênh lệch đã được giải quyết.');
    },
  });
  if (handover.isPending) return <SkeletonList rows={4} />;
  if (handover.isError) return <ErrorBanner error={handover.error} onRetry={() => void handover.refetch()} />;
  const h = handover.data.h;
  const escalated = h.status === 'ESCALATED';
  const st = statusPresentation('ShiftHandover', h.status);
  const errors = fieldErrorsOf(resolve.error);
  const valid = resolution.trim().length >= 3 && (!escalated || self || assigneeId !== '');
  const canAct = (h.status === 'DISCREPANCY' || escalated) && !done;

  return (
    <div className="stack">
      <Link to="/ca" className="link">← Theo dõi bàn giao ca</Link>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1 className="text-h1" style={{ margin: 0 }}>{canAct ? (escalated ? 'Xử lý quá hạn bàn giao ca' : 'Xử lý chênh lệch bàn giao ca') : 'Chi tiết bàn giao ca'} {h.id}</h1>
        <StatusBadge tone={st.tone} label={st.label} />
      </div>
      <section className="card stack" aria-label="Bàn giao">
        <dl className="kv">
          <dt>Người gửi</dt><dd>{h.submittedByName ?? h.submittedBy}</dd>
          <dt>Gửi lúc</dt><dd>{h.submittedAt ? formatDateTime(h.submittedAt) : 'Chưa gửi'}</dd>
          {h.deadlineAt ? <><dt>Hạn tiếp nhận</dt><dd>{formatDateTime(h.deadlineAt)}</dd></> : null}
          <dt>Tiền mặt hệ thống ghi</dt><dd>{formatMoney(h.summary.cashBalance ?? h.summary.cashCollected)}</dd>
          {h.cashInDrawer !== undefined ? <><dt>Tiền mặt trong két</dt><dd>{formatMoney(h.cashInDrawer)}</dd></> : null}
          <dt>Đơn đang mở</dt><dd>{h.summary.openOrders.length}</dd>
          <dt>Sự cố đang mở</dt><dd>{h.summary.openIncidents.length}</dd>
          {h.notes ? <><dt>Ghi chú</dt><dd>{h.notes}</dd></> : null}
          {h.resolvedByName ? <><dt>Người giải quyết</dt><dd>{h.resolvedByName}</dd></> : null}
          {h.resolution ? <><dt>Kết luận</dt><dd>{h.resolution}</dd></> : null}
        </dl>
      </section>
      {(h.comparison ?? []).length > 0 ? (
        <section className="card stack" aria-label="So sánh bàn giao và đối chiếu">
          <h2 className="text-h2" style={{ margin: 0 }}>So sánh bàn giao và đối chiếu</h2>
          <table className="diff-table">
            <thead><tr><th>Mục</th><th>Người gửi khai</th><th>Người nhận đếm</th><th>Chênh lệch</th></tr></thead>
            <tbody>
              {(h.comparison ?? []).map((c, n) => {
                const money = c.type === 'CASH';
                const fmt = (v: number | null) => (v === null ? '—' : money ? formatMoney(v) : String(v));
                return (
                  <tr key={n} className={c.difference ? 'diff-table__changed' : undefined}>
                    <td><span className="text-body-strong">{KIND[c.type] ?? 'Khác'}</span><br />{c.description}
                      {c.photoFileIds.length ? <FilePhotos fileIds={c.photoFileIds} label="Ảnh chênh lệch" /> : null}</td>
                    <td>{fmt(c.declaredValue)}</td><td>{fmt(c.countedValue)}</td>
                    <td>{c.difference === null ? '—' : money ? formatMoney(c.difference) : c.difference}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : null}
      {escalated && !done ? <Banner tone="attention">Ca sau chưa tiếp nhận trong thời hạn. Hãy chỉ định người tiếp nhận hoặc tự tiếp nhận.</Banner> : null}
      {done ? <Banner tone="good" action={<Button kind="secondary" onClick={() => navigate('/ca')}>Về danh sách</Button>}>{done}</Banner> : canAct && (
        <section className="card stack" aria-label="Kết luận của quản lý">
          {escalated ? (
            <>
              <Checkbox label="Tôi tự tiếp nhận ca này" checked={self} onChange={(e) => setSelf(e.target.checked)} />
              {!self ? (
                <Select label="Người tiếp nhận" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} error={errors.assigneeId}>
                  <option value="">Chọn nhân viên</option>
                  {(staff.data ?? []).filter((u) => u.id !== h.submittedBy).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.staffCode})</option>)}
                </Select>
              ) : null}
            </>
          ) : null}
          <TextArea label="Kết luận" required value={resolution} onChange={(e) => setResolution(e.target.value)} hint="Bắt buộc, ít nhất 3 ký tự" error={errors.resolution} />
        </section>
      )}
      <ErrorBanner error={resolve.error && Object.keys(errors).length === 0 ? resolve.error : null} onReload={() => void handover.refetch()} onRetry={() => resolve.mutate()} />
      {canAct && <BottomActionBar note={online ? undefined : 'Cần kết nối mạng'}>
        <Button size="lg" disabled={!canAct || !valid || !online} loading={resolve.isPending} loadingLabel="Đang lưu..." onClick={() => resolve.mutate()}>{escalated ? 'Chỉ định người tiếp nhận' : 'Ghi nhận kết luận'}</Button>
      </BottomActionBar>}
    </div>
  );
}
