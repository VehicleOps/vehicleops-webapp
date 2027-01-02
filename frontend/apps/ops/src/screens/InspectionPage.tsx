import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Check } from 'lucide-react';
import { ApiError } from '@vehicleops/api-client';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, compressImage, BottomActionBar, Button, ConfirmDialog, PhotoPicker, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { guardMessage } from '@vehicleops/domain';
import type { PhotoItem } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { GROUPS, GROUP_ITEMS, GROUP_LABEL, draftFromServer, emptyDraft, hasLocalWork, missingOf, photoId, sectionBody } from '../inspection';
import type { Condition, Group, InspectionDraft, SectionState, ServerSection } from '../inspection';
import { useOnlineNow } from '../lib';
import { opsDrafts, opsQueue, useQueuedCommands } from '../offline';

const MAX_PHOTOS = 12;

/**
 * TN-12 Biên bản kiểm tra: sáu nhóm theo thứ tự, ảnh bắt buộc theo nhóm, hoạt động ngoại tuyến.
 * Mỗi nhóm lưu vào hàng đợi (K01 và từng nhóm cho phép ngoại tuyến); chỉ gửi biên bản (K02) cần mạng.
 * Bản nháp lưu IndexedDB: đóng và mở lại ứng dụng vẫn còn (e).
 */
export function InspectionPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const orderId = params.get('don') ?? '';
  const type = params.get('loai') === 'RETURN' ? 'RETURN' : params.get('loai') === 'HANDOVER' ? 'HANDOVER' : 'PICKUP';
  const odoHint = params.get('odo') ?? '';
  const energyHint = params.get('nl') ?? '';
  const navigate = useNavigate();
  const location = useLocation();
  // Màn gọi vừa sinh mã mới thì chắc chắn máy chủ chưa có biên bản; dấu này chỉ dùng một lần.
  const fresh = useRef(Boolean((location.state as { fresh?: boolean } | null)?.fresh));
  const online = useOnlineNow();
  const draftKey = `inspection:${id}`;
  const [draft, setDraft] = useState<InspectionDraft | null>(null);
  const [restored, setRestored] = useState<'draft' | 'server' | null>(null);
  const [locked, setLocked] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<Group | null>('ODO');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  // Ảnh xem trước theo mã ảnh chờ tải; chỉ có trong phiên hiện tại, bản nháp khôi phục hiện tên tệp.
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const queued = useQueuedCommands(id);
  const failed = queued.filter((c) => c.status === 'failed');

  // Thứ tự nguồn: bản nháp đã sửa trên máy, rồi dữ liệu máy chủ, rồi biên bản mới (K01 xếp hàng đợi, an toàn khi ngoại tuyến).
  // Không đọc được máy chủ mà cũng không biết biên bản là mới thì báo lỗi, không hiện biểu mẫu rỗng.
  useEffect(() => {
    let active = true;
    void (async () => {
      const saved = (await opsDrafts.load<InspectionDraft>(draftKey).catch(() => undefined))?.value;
      let base: InspectionDraft | undefined;
      let source: 'draft' | 'server' | null = null;
      if (saved && hasLocalWork(saved)) {
        base = saved;
        source = 'draft';
      } else if (saved || !fresh.current) {
        try {
          const view = (await internalApi.get<{ status?: string; sections?: Partial<Record<Group, ServerSection>> }>(`/inspections/${id}`)).data;
          if (view.status && view.status !== 'IN_PROGRESS') {
            if (active) setLocked(view.status);
            return;
          }
          base = draftFromServer(view.sections ?? {});
          if (Object.keys(view.sections ?? {}).length > 0) source = 'server';
        } catch (e) {
          const missing = e instanceof ApiError && e.status === 404;
          if (!missing && !saved?.origin) {
            if (active) setLoadError(e);
            return;
          }
          base = saved;
        }
      }
      base ??= { ...emptyDraft(), edited: false, origin: 'new' };
      if (type === 'RETURN') {
        // Số km và mức năng lượng đã ghi lúc nhận lại xe được điền sẵn (chưa lưu nhóm).
        const { ODO, NHIEN_LIEU } = base.sections;
        if (!ODO.odo) ODO.odo = odoHint;
        if (!NHIEN_LIEU.energy) NHIEN_LIEU.energy = energyHint;
      }
      if (!active) return;
      if (!base.started) {
        await opsQueue.enqueue({ recordKey: id, method: 'PUT', path: `/inspections/${id}`, body: { rentalOrderId: orderId, type } });
        base.started = true;
      }
      await opsDrafts.save(draftKey, base).catch(() => undefined);
      if (!active) return;
      setDraft(base);
      setRestored(source);
      if (fresh.current) {
        fresh.current = false;
        navigate({ search: location.search }, { replace: true, state: null });
      }
    })();
    return () => {
      active = false;
    };
  }, [draftKey, id, orderId, type, odoHint, energyHint, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback((change: InspectionDraft) => {
    const next = { ...change, edited: true };
    setDraft(next);
    void opsDrafts.save(draftKey, next).catch(() => undefined);
  }, [draftKey]);

  const patchSection = (g: Group, change: Partial<SectionState>) =>
    draft && update({ ...draft, sections: { ...draft.sections, [g]: { ...draft.sections[g], ...change, saved: false } } });

  async function addPhotos(g: Group, files: File[]) {
    if (!draft) return;
    const added = [];
    const urls: Record<string, string> = {};
    for (const file of files) {
      const smaller = await compressImage(file);
      const ref = await opsQueue.enqueueUpload(smaller, smaller.name, 'INSPECTION_PHOTO');
      if (typeof URL.createObjectURL === 'function') urls[ref.$upload] = URL.createObjectURL(file);
      added.push({ ref, name: file.name });
    }
    setPreviews((p) => ({ ...p, ...urls }));
    patchSection(g, { photos: [...draft.sections[g].photos, ...added] });
  }

  async function saveGroup(g: Group) {
    if (!draft) return;
    const s = draft.sections[g];
    await opsQueue.enqueue({ recordKey: id, method: 'PUT', path: `/inspections/${id}/sections/${g}`, body: sectionBody(g, s) });
    update({ ...draft, sections: { ...draft.sections, [g]: { ...s, saved: true } } });
    const next = GROUPS[GROUPS.indexOf(g) + 1];
    if (next) setOpen(next);
  }

  const allSaved = !!draft && GROUPS.every((g) => draft.sections[g].saved && !missingOf(g, draft.sections[g]));
  const savedCount = GROUPS.filter((g) => draft?.sections[g].saved).length;

  /** Đồng bộ hàng đợi rồi gửi biên bản (K02). Cần mạng. */
  async function submit() {
    setBusy(true);
    setError(null);
    setSyncNote(null);
    try {
      await opsQueue.flush();
      // Chỉ quan tâm lệnh của biên bản này; lệnh của bản ghi khác lỗi không chặn việc gửi biên bản.
      const left = (await opsQueue.commands()).filter((c) => c.recordKey === id);
      if (left.length > 0) {
        setSyncNote(left.some((c) => c.status === 'failed')
          ? 'Có mục chưa đồng bộ được. Xem lại các mục báo lỗi bên dưới.'
          : 'Chưa đồng bộ xong do mất kết nối. Thử lại khi có mạng.');
        return;
      }
      const current = await internalApi.get<unknown>(`/inspections/${id}`);
      await internalApi.post(`/inspections/${id}/submit`, { ...(current.etag && { ifMatch: current.etag }) });
      await opsDrafts.remove(draftKey).catch(() => undefined);
      navigate(`/bien-ban/${id}/xac-nhan?don=${orderId}&loai=${type}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function voidInspection() {
    setBusy(true);
    setError(null);
    try {
      await opsQueue.flush();
      if ((await opsQueue.commands()).some((c) => c.recordKey === id)) throw new Error('offline');
      const current = await internalApi.get<unknown>(`/inspections/${id}`);
      await internalApi.post(`/inspections/${id}/void`, { ...(current.etag && { ifMatch: current.etag }), body: { reason: voidReason.trim() } });
      await opsDrafts.remove(draftKey).catch(() => undefined);
      navigate('/viec-hom-nay');
    } catch (e) {
      setError(e);
      setVoiding(false);
    } finally {
      setBusy(false);
    }
  }

  const voidDialog = voiding ? (
        <ConfirmDialog title="Hủy biên bản?" kind="danger" confirmLabel="Hủy biên bản" pending={busy} onConfirm={() => void voidInspection()} onCancel={() => setVoiding(false)}>
          <div className="stack" style={{ gap: 'var(--space-2)' }}>
            <p style={{ margin: 0 }}>Biên bản lập nhầm sẽ bị hủy và không dùng lại được.</p>
            <TextArea label="Lý do" required value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
          </div>
        </ConfirmDialog>
      ) : null;

  if (loadError) {
    return (
      <div className="stack">
        <Link to={`/don/${orderId}`} className="link">← Đơn {orderId}</Link>
        <ErrorBanner error={loadError} onRetry={() => { setLoadError(null); setAttempt((n) => n + 1); }} />
        <Banner tone="warning">Chưa tải được biên bản nên chưa thể sửa. Dữ liệu đã lưu không bị mất; thử lại khi có mạng.</Banner>
      </div>
    );
  }
  if (locked) {
    return (
      <div className="stack">
        <Link to={`/don/${orderId}`} className="link">← Đơn {orderId}</Link>
        <ErrorBanner error={error} />
        <Banner tone="info">{locked === 'RECORDED' ? 'Biên bản đã gửi, đang chờ khách xác nhận nên không sửa được.' : 'Biên bản này không còn sửa được.'}</Banner>
        {locked === 'RECORDED' ? (
          <BottomActionBar>
            <Button kind="ghost" onClick={() => setVoiding(true)} disabled={!online}>Hủy biên bản lập nhầm</Button>
            <Button size="lg" onClick={() => navigate(`/bien-ban/${id}/xac-nhan?don=${orderId}&loai=${type}`)}>Sang khách xác nhận</Button>
          </BottomActionBar>
        ) : null}
        {voidDialog}
      </div>
    );
  }
  if (!draft) return <SkeletonList rows={4} />;

  return (
    <div className="stack">
      <Link to={`/don/${orderId}`} className="link">← Đơn {orderId}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>{type === 'RETURN' ? 'Biên bản nhận lại' : 'Biên bản bàn giao'}</h1>
      <div className="ops-split">
      <div className="stack">
        {restored === 'draft' ? <Banner tone="info">Đã khôi phục bản nháp biên bản đang lập dở.</Banner> : null}
        {restored === 'server' ? <Banner tone="info">Đã nạp lại nội dung biên bản đã lưu. Sửa nhóm cần chỉnh rồi lưu nhóm đó.</Banner> : null}
        {!online ? <Banner tone="warning">Đang ngoại tuyến. Vẫn lập biên bản được; dữ liệu và ảnh sẽ đồng bộ khi có mạng.</Banner> : null}
        {failed.length > 0 ? (
          <Banner tone="attention">
            <div className="stack" style={{ gap: 'var(--space-2)' }}>
              <span>{failed.length} mục chưa đồng bộ được. Xem lại, rồi gửi lại hoặc bỏ mục đó.</span>
              {failed.map((c) => (
                <span key={c.id} className="row">
                  <span className="text-small">{c.failure?.code === 'INSPECTION_ALREADY_EXISTS' ? guardMessage(c.failure.code) : c.failure?.httpStatus === 412 ? 'Xung đột phiên bản'
                    : c.failure?.code === 'INVALID_TRANSITION' && c.path === `/inspections/${id}` && type !== 'RETURN'
                      ? 'Chưa thể lập biên bản. Kiểm tra lại đơn và xe đã được giữ cho lượt giao này rồi gửi lại.'
                      : c.failure?.httpStatus === 409 ? 'Trạng thái hiện tại không cho phép thao tác này.' : 'Dữ liệu bị từ chối'}</span>
                  <Button kind="secondary" onClick={() => void opsQueue.retry(c.id)}>Gửi lại</Button>
                  <Button kind="ghost" onClick={() => void opsQueue.discard(c.id)}>Bỏ</Button>
                </span>
              ))}
            </div>
          </Banner>
        ) : null}
        {syncNote ? <Banner tone="warning">{syncNote}</Banner> : null}
        <ErrorBanner error={error} onRetry={() => void submit()} />
        <p className="text-small text-muted" style={{ margin: 0 }}>Nhóm đã lưu: {savedCount}/{GROUPS.length}</p>

        {GROUPS.map((g) => {
          const s = draft.sections[g];
          const missing = missingOf(g, s);
          const expanded = open === g;
          const photos: PhotoItem[] = s.photos.map((p) => ({
            id: photoId(p), name: p.name, status: typeof p.ref === 'string' ? 'done' : 'queued', ...(previews[photoId(p)] && { previewUrl: previews[photoId(p)] as string }),
          }));
          return (
            <section key={g} className="expandable" aria-label={GROUP_LABEL[g]}>
              <button type="button" className="expandable__head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g)}>
                <span className="text-title">{GROUP_LABEL[g]}</span>
                {s.saved && !missing ? <StatusBadge tone="good" label="Đã lưu" /> : missing && s.photos.length + Number(Boolean(s.odo || s.energy)) > 0 ? <StatusBadge tone="warning" label={missing} /> : <StatusBadge tone="neutral" label="Chưa lưu" />}
              </button>
              {expanded ? (
                <div className="expandable__body stack">
                  {g === 'ODO' ? <TextInput label="Số km hiện tại" inputMode="numeric" value={s.odo} onChange={(e) => patchSection(g, { odo: e.target.value.replace(/\D/g, '') })} /> : null}
                  {g === 'NHIEN_LIEU' ? <TextInput label="Mức nhiên liệu hoặc pin (%)" inputMode="numeric" value={s.energy} onChange={(e) => patchSection(g, { energy: e.target.value.replace(/\D/g, '') })} /> : null}
                  {(GROUP_ITEMS[g] ?? []).map((it) => {
                    const v = s.items[it.code] ?? { condition: 'OK' as Condition, note: '' };
                    return (
                      <div key={it.code} className="stack" style={{ gap: 'var(--space-2)' }}>
                        <div className="row row--between">
                          <span>{it.label}</span>
                          <div className="seg2" role="group" aria-label={it.label} style={{ minWidth: 200 }}>
                            {(['OK', 'DAMAGED'] as const).map((c) => (
                              <button key={c} type="button" className={`seg2__item${v.condition === c ? ' seg2__item--on' : ''}`} aria-pressed={v.condition === c}
                                onClick={() => patchSection(g, { items: { ...s.items, [it.code]: { ...v, condition: c } } })}>
                                {c === 'OK' ? 'Bình thường' : 'Hư hỏng'}
                              </button>
                            ))}
                          </div>
                        </div>
                        {v.condition === 'DAMAGED' ? (
                          <TextArea label={`Mô tả hư hỏng: ${it.label}`} value={v.note} onChange={(e) => patchSection(g, { items: { ...s.items, [it.code]: { ...v, note: e.target.value } } })} />
                        ) : null}
                      </div>
                    );
                  })}
                  <PhotoPicker label={MIN_LABEL(g)} items={photos} max={MAX_PHOTOS} onAdd={(files) => void addPhotos(g, files)}
                    onRemove={(pid) => patchSection(g, { photos: s.photos.filter((p) => photoId(p) !== pid) })} />
                  {missing ? <p className="field__note">{missing}</p> : null}
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <Button disabled={Boolean(missing)} onClick={() => void saveGroup(g)}>{s.saved ? <><Check size={16} aria-hidden="true" /> Đã lưu</> : 'Lưu nhóm'}</Button>
                  </div>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
      <div className="ops-split__aside">
        <div><Button kind="ghost" onClick={() => setVoiding(true)} disabled={!online}>Hủy biên bản lập nhầm</Button></div>

        <BottomActionBar note={!online ? 'Ngoại tuyến: lưu trên máy, gửi khi có mạng.' : !allSaved ? 'Lưu đủ sáu nhóm để chuyển khách xác nhận.' : undefined}>
          {online ? (
            <Button size="lg" disabled={!allSaved || busy} loading={busy} loadingLabel="Đang đồng bộ..." onClick={() => void submit()}>Hoàn tất, chuyển khách xác nhận</Button>
          ) : (
            <Button size="lg" disabled={!allSaved} onClick={() => navigate('/viec-hom-nay')}>Lưu và đồng bộ sau</Button>
          )}
        </BottomActionBar>
      </div>
      </div>

      {voidDialog}
    </div>
  );
}

const MIN_LABEL = (g: Group) => (g === 'NGOAI_THAT' ? 'Ảnh ngoại thất (trước, sau, hai bên)' : g === 'ODO' ? 'Ảnh đồng hồ' : 'Ảnh');
