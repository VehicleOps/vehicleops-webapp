import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Check } from 'lucide-react';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, compressImage, BottomActionBar, Button, ConfirmDialog, PhotoPicker, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { guardMessage } from '@vehicleops/domain';
import type { PhotoItem } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { GROUPS, GROUP_ITEMS, GROUP_LABEL, emptyDraft, missingOf, sectionBody } from '../inspection';
import type { Condition, Group, InspectionDraft, SectionState } from '../inspection';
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
  const online = useOnlineNow();
  const draftKey = `inspection:${id}`;
  const [draft, setDraft] = useState<InspectionDraft | null>(null);
  const [restored, setRestored] = useState(false);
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

  // Khôi phục bản nháp; chưa có thì bắt đầu một biên bản mới (K01 xếp hàng đợi, an toàn khi ngoại tuyến).
  useEffect(() => {
    let active = true;
    void (async () => {
      const saved = await opsDrafts.load<InspectionDraft>(draftKey).catch(() => undefined);
      const base = saved?.value ?? emptyDraft();
      if (!saved && type === 'RETURN') {
        // Số km và mức năng lượng đã ghi lúc nhận lại xe được điền sẵn (chưa lưu nhóm).
        base.sections.ODO.odo = odoHint;
        base.sections.NHIEN_LIEU.energy = energyHint;
      }
      if (!active) return;
      if (!base.started) {
        await opsQueue.enqueue({ recordKey: id, method: 'PUT', path: `/inspections/${id}`, body: { rentalOrderId: orderId, type } });
        base.started = true;
        await opsDrafts.save(draftKey, base).catch(() => undefined);
      }
      if (active) {
        setDraft(base);
        setRestored(Boolean(saved && saved.value.started));
      }
    })();
    return () => {
      active = false;
    };
  }, [draftKey, id, orderId, type, odoHint, energyHint]);

  const update = useCallback((next: InspectionDraft) => {
    setDraft(next);
    void opsDrafts.save(draftKey, next).catch(() => undefined);
  }, [draftKey]);

  if (!draft) return <SkeletonList rows={4} />;
  const patchSection = (g: Group, change: Partial<SectionState>) =>
    update({ ...draft, sections: { ...draft.sections, [g]: { ...draft.sections[g], ...change, saved: false } } });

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

  const allSaved = GROUPS.every((g) => draft.sections[g].saved && !missingOf(g, draft.sections[g]));
  const savedCount = GROUPS.filter((g) => draft.sections[g].saved).length;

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

  return (
    <div className="stack">
      <Link to={`/don/${orderId}`} className="link">← Đơn {orderId}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>{type === 'RETURN' ? 'Biên bản nhận lại' : 'Biên bản bàn giao'}</h1>
      <div className="ops-split">
      <div className="stack">
        {restored ? <Banner tone="info">Đã khôi phục bản nháp biên bản đang lập dở.</Banner> : null}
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
            id: p.ref.$upload, name: p.name, status: 'queued', ...(previews[p.ref.$upload] && { previewUrl: previews[p.ref.$upload] as string }),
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
                    onRemove={(pid) => patchSection(g, { photos: s.photos.filter((p) => p.ref.$upload !== pid) })} />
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

      {voiding ? (
        <ConfirmDialog title="Hủy biên bản?" kind="danger" confirmLabel="Hủy biên bản" pending={busy} onConfirm={() => void voidInspection()} onCancel={() => setVoiding(false)}>
          <div className="stack" style={{ gap: 'var(--space-2)' }}>
            <p style={{ margin: 0 }}>Biên bản lập nhầm sẽ bị hủy và không dùng lại được.</p>
            <TextArea label="Lý do" required value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
          </div>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

const MIN_LABEL = (g: Group) => (g === 'NGOAI_THAT' ? 'Ảnh ngoại thất (trước, sau, hai bên)' : g === 'ODO' ? 'Ảnh đồng hồ' : 'Ảnh');
