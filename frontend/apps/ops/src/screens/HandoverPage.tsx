import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatDateTime, formatMoney, statusPresentation } from '@vehicleops/domain';
import { internalApi, isDemoApi, useInternalSession } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, ConfirmDialog, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { opsQueue, useAllQueued } from '../offline';
import { useCurrentShift } from '../queries';
import type { ListResponse, ShiftHandover } from '../types';

/** Hộp thoại OV-sync: liệt kê lệnh chưa đồng bộ, "Đồng bộ ngay" gọi hàng đợi. */
export function SyncDialog({ onClose }: { onClose: () => void }) {
  const queued = useAllQueued();
  const [syncing, setSyncing] = useState(false);
  const sync = async () => {
    setSyncing(true);
    try { await opsQueue.flush(); } catch { /* lỗi mạng: giữ nguyên hàng đợi */ } finally { setSyncing(false); }
  };
  return (
    <ConfirmDialog title="Còn dữ liệu chưa đồng bộ" confirmLabel="Đồng bộ ngay" cancelLabel="Đóng" pending={syncing} onConfirm={() => void sync()} onCancel={onClose}>
      <p style={{ margin: 0 }}>Cần đồng bộ xong trước khi gửi bàn giao ca.</p>
      <ul className="plain-list" aria-label="Danh sách chờ đồng bộ">
        {queued.map((c) => (
          <li key={c.id}>
            {c.recordKey}{' '}
            <StatusBadge tone={c.status === 'failed' ? 'attention' : 'warning'} label={c.status === 'failed' ? 'Lỗi, cần xem lại' : 'Chờ đồng bộ'} />
          </li>
        ))}
      </ul>
    </ConfirmDialog>
  );
}

/** TN-09 Bàn giao ca: lập (H01), ghi chú, gửi (H02). Không gửi khi còn bản ghi chưa đồng bộ. Cần mạng. */
export function HandoverPage() {
  const { state } = useInternalSession();
  const me = state.status === 'authenticated' ? state.user.id : '';
  const current = useCurrentShift();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const queued = useAllQueued();
  const [showSync, setShowSync] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const [count, setCount] = useState<{ value: string; etag: string | null | undefined } | null>(null);
  const cash = count?.value ?? null;
  const list = useQuery({
    queryKey: ['shift-handovers', 'mine', me],
    queryFn: async () => (await internalApi.get<ListResponse<ShiftHandover>>('/shift-handovers', { query: { scope: 'current' } })).data.items,
    select: (rows) => rows.find((h) => h.submittedBy === me && (!current.data?.shiftId || !h.shift || h.shift.id === current.data.shiftId)) ?? null,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['shift-handovers'] });
  const create = useMutation({
    mutationFn: () => internalApi.post<ShiftHandover>('/shift-handovers', { body: {} }),
    onSuccess: refresh,
  });
  const detail = useQuery({
    queryKey: ['shift-handovers', 'draft', list.data?.id],
    enabled: list.data?.status === 'DRAFT' && !current.data?.pendingHandoverId,
    refetchOnMount: 'always',
    refetchInterval: 15000,
    queryFn: () => internalApi.get<ShiftHandover>(`/shift-handovers/${list.data?.id}`),
  });
  const submit = useMutation({
    mutationFn: async () => {
      const h = detail.data?.data;
      if (!h) return;
      let etag = detail.data?.etag;
      const patch = { ...(notes !== null && notes !== h.notes && { notes }), ...(cash !== null && cash !== '' && Number(cash) !== h.cashInDrawer && { cashInDrawer: Number(cash) }) };
      if (Object.keys(patch).length) etag = (await internalApi.patch<ShiftHandover>(`/shift-handovers/${h.id}`, { ...(etag && { ifMatch: etag }), body: patch })).etag ?? etag;
      await internalApi.post(`/shift-handovers/${h.id}/submit`, { ...(etag && { ifMatch: etag }) });
    },
    onSuccess: refresh,
  });

  if (list.isPending || (!isDemoApi() && current.isPending)) return <SkeletonList rows={4} />;
  if (current.isError) return <ErrorBanner error={current.error} onRetry={() => void current.refetch()} />;
  if (current.data?.pendingHandoverId) return (
    <Banner tone="waiting" action={<Link to="/ca" className="link">Về Ca của tôi</Link>}>
      Cần hoàn tất tiếp nhận ca trước khi lập hoặc gửi bàn giao.
    </Banner>
  );
  if (list.isError) return <ErrorBanner error={list.error} onRetry={() => void list.refetch()} />;
  if (list.data?.status === 'DRAFT' && detail.isPending) return <SkeletonList rows={4} />;
  if (list.data?.status === 'DRAFT' && detail.isError) return <ErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />;
  const h = list.data?.status === 'DRAFT' ? detail.data?.data ?? list.data : list.data;
  const failure = create.error ?? submit.error;
  const reload = () => { setCount(null); create.reset(); submit.reset(); void refresh(); };
  const stale = h?.status === 'DRAFT' && ((submit.error instanceof ApiError && submit.error.status === 412) || (count !== null && count.etag !== detail.data?.etag));
  const existing = create.error instanceof ApiError && create.error.status === 409;
  const blocked = queued.length > 0;
  const status = h ? statusPresentation('ShiftHandover', h.status) : null;

  return (
    <div className="stack">
      <Link to="/ca" className="link">← Ca của tôi</Link>
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Bàn giao ca</h1>
        {status ? <StatusBadge tone={status.tone} label={status.label} /> : null}
      </div>
      {!online ? <Banner tone="warning">Cần kết nối mạng để bàn giao ca.</Banner> : null}
      {stale ? (
        <Banner tone="attention" action={<Button kind="secondary" onClick={reload}>Tải lại</Button>}>
          Bản nháp hoặc số dư két đã thay đổi. Hãy tải lại và kiểm đếm lại trước khi gửi.
        </Banner>
      ) : <ErrorBanner error={failure} onReload={reload} onRetry={() => reload()} />}
      {existing ? <Banner tone="info">Đã có một bàn giao đang mở. Hãy tải lại để tiếp tục.</Banner> : null}

      {!h ? (
        <>
          <Banner tone="info">Hệ thống sẽ tổng hợp xe, đơn đang mở, sự cố và tiền mặt của ca để bạn rà soát trước khi gửi.</Banner>
          <BottomActionBar>
            <Button size="lg" disabled={!online} loading={create.isPending} loadingLabel="Đang lập..." onClick={() => create.mutate()}>Lập bàn giao ca</Button>
          </BottomActionBar>
        </>
      ) : (
        <>
          <section className="card stack" aria-label="Tổng hợp ca">
            <dl className="kv">
              <dt>Số dư két theo hệ thống</dt><dd>{formatMoney(h.summary.cashBalance ?? h.summary.cashCollected)}</dd>
              {h.cashInDrawer !== undefined ? <><dt>Tiền mặt đếm trong két</dt><dd>{formatMoney(h.cashInDrawer)}</dd></> : null}
              <dt>Đơn đang mở</dt><dd>{h.summary.openOrders.length}</dd>
              <dt>Đơn chờ giao</dt><dd>{h.summary.pendingPickups.length}</dd>
              <dt>Xe tại chi nhánh</dt><dd>{h.summary.vehiclesAtBranch.length}</dd>
              <dt>Sự cố đang mở</dt><dd>{h.summary.openIncidents.length}</dd>
            </dl>
          </section>
          {h.status === 'DRAFT' ? (
            <>
              <section className="card stack">
                <TextInput label="Tiền mặt đếm trong két (đ)" inputMode="numeric" disabled={stale || !detail.data?.etag} value={stale ? '' : cash ?? (h.cashInDrawer !== undefined ? String(h.cashInDrawer) : '')} onChange={(e) => setCount({ value: e.target.value.replace(/\D/g, ''), etag: detail.data?.etag })} error={fieldErrorsOf(submit.error).cashInDrawer} hint={`Máy chủ tổng hợp ${formatMoney(h.summary.cashBalance ?? h.summary.cashCollected)}. Ghi số bạn đếm thực tế để ca sau đối chiếu.`} />
                <TextArea label="Ghi chú cho ca sau" value={notes ?? h.notes} onChange={(e) => setNotes(e.target.value)} />
              </section>
              {blocked ? (
                <Banner tone="warning" action={<Button kind="secondary" onClick={() => setShowSync(true)}>Xem và đồng bộ</Button>}>
                  Còn {queued.length} biên bản chưa đồng bộ.
                </Banner>
              ) : null}
              <BottomActionBar>
                <Button size="lg" disabled={stale || blocked || !online || !detail.data?.etag || detail.isFetching} loading={submit.isPending} loadingLabel="Đang gửi..." onClick={() => submit.mutate()}>Gửi bàn giao</Button>
              </BottomActionBar>
            </>
          ) : null}
          {h.status === 'SUBMITTED' ? <Banner tone="waiting">Đã gửi, chờ ca sau tiếp nhận{h.deadlineAt ? ` trước ${formatDateTime(h.deadlineAt)}` : ''}.</Banner> : null}
          {h.status === 'DISCREPANCY' || h.status === 'ESCALATED' ? <Banner tone="attention">Bàn giao đang chờ quản lý xử lý.</Banner> : null}
        </>
      )}
      {showSync ? <SyncDialog onClose={() => setShowSync(false)} /> : null}
    </div>
  );
}
