import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatDate } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, ConfirmDialog, DataTable, Drawer, EmptyState, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { TERMS_KINDS, today } from '../labels';
import type { TermsVersion } from '../types';

const STATUS: Record<string, { label: string; tone: 'good' | 'neutral' | 'waiting' }> = {
  CURRENT: { label: 'Hiện hành', tone: 'good' }, DRAFT: { label: 'Nháp', tone: 'waiting' }, SCHEDULED: { label: 'Chờ hiệu lực', tone: 'waiting' }, SUPERSEDED: { label: 'Cũ', tone: 'neutral' }, OLD: { label: 'Cũ', tone: 'neutral' },
};
interface PublishResult { effect?: 'IMMEDIATE' | 'SCHEDULED'; customersToReaccept?: number | null; effectiveFrom?: string }
function publishedText(r?: PublishResult): string {
  if (r?.effect === 'SCHEDULED') return `Đã phát hành, văn bản sẽ có hiệu lực từ ${r.effectiveFrom ? formatDate(r.effectiveFrom) : 'ngày hiệu lực'}. Khách sẽ được yêu cầu đồng ý lại từ ngày đó.`;
  const n = r?.customersToReaccept;
  return `Đã phát hành phiên bản mới.${typeof n === 'number' && n > 0 ? ` Có ${n} khách cần đồng ý lại.` : ''}`;
}

const futureHint = 'Chỉ có thể phát hành khi đến ngày hiệu lực. Bạn có thể lưu nháp trước.';
const future = (date: string | null) => !!date && date > today();

/** GD-03 Văn bản điều khoản: danh sách phiên bản, ngăn kéo soạn (lưu nháp, phát hành), phát hành không đảo ngược. */
export function TermsPage() {
  const queryClient = useQueryClient();
  const [drawer, setDrawer] = useState<TermsVersion | 'new' | null>(null);
  const [preview, setPreview] = useState<{ id: string; publish: boolean } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['terms-versions'],
    queryFn: async () => (await internalApi.get<TermsVersion[]>('/terms-versions')).data,
  });
  const refresh = () => Promise.all(['terms-versions', 'audit-events'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  const rows = query.data ?? [];
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'flex-end' }}><Button onClick={() => { setDone(null); setDrawer('new'); }}>Soạn phiên bản mới</Button></div>
      {done ? <Banner tone="good">{done}</Banner> : null}
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={3} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có phiên bản nào" body="Soạn phiên bản đầu tiên của điều khoản." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Phiên bản điều khoản" rows={rows} rowKey={(t) => t.id}
          columns={[
            { key: 'v', header: 'Phiên bản', render: (t) => t.version },
            { key: 'k', header: 'Loại', render: (t) => TERMS_KINDS[t.kind] ?? 'Văn bản khác' },
            { key: 'e', header: 'Hiệu lực từ', render: (t) => t.effectiveFrom ? formatDate(t.effectiveFrom) : '—' },
            { key: 's', header: 'Trạng thái', render: (t) => { const s = STATUS[t.status] ?? { label: 'Khác', tone: 'neutral' as const }; return <StatusBadge tone={s.tone} label={s.label} />; } },
          ]}
          actions={(t) => (
            <>
              <Button kind="secondary" onClick={() => setPreview({ id: t.id, publish: false })}>Xem nội dung</Button>
              {t.status === 'DRAFT' ? <>
                <Button kind="secondary" onClick={() => { setDone(null); setDrawer(t); }}>Sửa</Button>
                <Button kind="secondary" disabled={future(t.effectiveFrom)} onClick={() => { setDone(null); setPreview({ id: t.id, publish: true }); }}>Phát hành</Button>
                {future(t.effectiveFrom) ? <span className="text-small text-muted">Chờ đến ngày hiệu lực</span> : null}
              </> : null}
            </>
          )} />
      ) : null}
      {drawer ? <ComposeDrawer draft={drawer === 'new' ? null : drawer} onClose={() => setDrawer(null)} onPublished={(r) => setDone(publishedText(r))} onDrafted={() => setDone('Đã lưu bản nháp.')} /> : null}
      {preview ? <VersionPreview id={preview.id} publish={preview.publish} onClose={() => setPreview(null)}
        onPublished={(r) => { setPreview(null); setDone(publishedText(r)); void refresh(); }} /> : null}
    </div>
  );
}

function VersionPreview({ id, publish, onClose, onPublished }: {
  id: string; publish: boolean; onClose: () => void; onPublished: (result: PublishResult) => void;
}) {
  const client = useQueryClient();
  const detail = useQuery({
    queryKey: ['terms-versions', id],
    queryFn: async () => {
      const r = await internalApi.get<TermsVersion>(`/terms-versions/${id}`);
      return { t: r.data, etag: r.etag ?? r.data.etag };
    },
    refetchOnWindowFocus: false,
  });
  const release = useMutation({
    mutationFn: async (ifMatch: string) => (await internalApi.post<PublishResult>(`/terms-versions/${id}/publish`, { ifMatch, body: {} })).data,
    onSuccess: onPublished,
  });
  const doc = detail.data?.t;
  const tag = detail.data?.etag;
  const content = (
    <div className="stack">
      {detail.isPending ? <SkeletonList rows={3} /> : null}
      <ErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
      {doc ? <>
        <strong>{TERMS_KINDS[doc.kind] ?? 'Văn bản điều khoản'} · Phiên bản {doc.version}</strong>
        {doc.effectiveFrom ? <span>Hiệu lực từ {formatDate(doc.effectiveFrom)}</span> : null}
        <div tabIndex={publish ? 0 : undefined} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: publish ? '30dvh' : undefined, overflowY: 'auto' }}>{doc.content}</div>
        {publish && doc.status !== 'DRAFT' ? <Banner tone="attention">Phiên bản này không còn là bản nháp.</Banner> : null}
        {publish && future(doc.effectiveFrom) ? <Banner tone="info">{futureHint}</Banner> : null}
      </> : null}
      <ErrorBanner error={release.error} onReload={() => { release.reset(); void client.invalidateQueries({ queryKey: ['terms-versions'] }); }} />
    </div>
  );
  if (!publish) return (
    <Drawer title="Nội dung văn bản" onClose={onClose} footer={<Button kind="secondary" onClick={onClose}>Đóng văn bản</Button>}>
      {content}
    </Drawer>
  );
  return (
    <ConfirmDialog title="Phát hành phiên bản này?" confirmLabel="Phát hành" kind="danger" pending={release.isPending}
      disabled={!tag || detail.isFetching || detail.isError || !doc?.content || doc.status !== 'DRAFT' || future(doc.effectiveFrom)}
      onConfirm={() => { if (tag) release.mutate(tag); }} onCancel={onClose}>
      {content}
      <p>Phát hành không thể hoàn tác.</p>
    </ConfirmDialog>
  );
}

function ComposeDrawer({ draft, onClose, onDrafted, onPublished }: { draft: TermsVersion | null; onClose: () => void; onDrafted: () => void; onPublished: (r?: PublishResult) => void }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState(draft?.kind ?? 'RENTAL_TERMS');
  const [content, setContent] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(draft?.effectiveFrom ?? today());
  const [confirm, setConfirm] = useState(false);
  const [savedDraft, setSavedDraft] = useState(false);
  const [loaded, setLoaded] = useState(!draft);
  const [etag, setEtag] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ['terms-versions', draft?.id],
    enabled: Boolean(draft),
    queryFn: async () => { const r = await internalApi.get<TermsVersion>(`/terms-versions/${draft!.id}`); return { t: r.data, etag: r.etag ?? r.data.etag ?? null }; },
  });
  if (detail.data && !loaded && !detail.isFetching && !detail.isError) {
    setContent(detail.data.t.content ?? '');
    setEffectiveFrom(detail.data.t.effectiveFrom ?? today());
    setEtag(detail.data.etag);
    setLoaded(true);
  }
  const past = effectiveFrom !== '' && effectiveFrom < today();
  const save = useMutation({
    mutationFn: async (andPublish: boolean) => {
      let id = draft?.id; let tag = etag;
      if (draft) {
        const r = await internalApi.put<TermsVersion>(`/terms-versions/${draft.id}`, { ...(tag && { ifMatch: tag }), body: { content: content.trim(), effectiveFrom } });
        tag = r.etag ?? r.data.etag ?? null;
      } else {
        const r = await internalApi.post<TermsVersion>('/terms-versions', { body: { kind, content: content.trim(), effectiveFrom } });
        id = r.data.id; tag = r.etag ?? r.data.etag ?? null;
      }
      if (!andPublish) return undefined;
      setSavedDraft(true);
      if (!tag) throw new ApiError(428, { status: 428, code: 'PRECONDITION_REQUIRED' });
      return (await internalApi.post<PublishResult>(`/terms-versions/${id}/publish`, { ifMatch: tag, body: {} })).data;
    },
    onSuccess: (r, andPublish) => {
      if (andPublish) {
        onPublished(r);
        void queryClient.invalidateQueries({ queryKey: ['audit-events'] });
      } else onDrafted();
      onClose();
    },
    onSettled: () => { setConfirm(false); void queryClient.invalidateQueries({ queryKey: ['terms-versions'] }); },
  });
  const errors = fieldErrorsOf(save.error);
  const pastFromApi = save.error instanceof ApiError && save.error.status === 400 && save.error.fieldErrors.some((f) => f.field === 'effectiveFrom' && f.code === 'MUST_NOT_BE_PAST');
  const ready = !savedDraft && !save.isPending && loaded && (!draft || !!etag) && content.trim().length >= 20 && effectiveFrom !== '' && !past;
  return (
    <Drawer title={draft ? 'Sửa bản nháp' : 'Soạn phiên bản mới'} onClose={onClose} footer={<>
      <Button kind="secondary" disabled={!ready} loading={save.isPending && !confirm} loadingLabel="Đang lưu..." onClick={() => save.mutate(false)}>Lưu nháp</Button>
      <Button disabled={!ready || future(effectiveFrom)} onClick={() => setConfirm(true)}>Phát hành</Button>
    </>}>
      <div className="stack">
        {detail.isLoading ? <SkeletonList rows={2} /> : null}
        <ErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
        {savedDraft && save.isError ? <Banner tone="warning">Đã lưu nháp. Hãy đóng cửa sổ và kiểm tra trạng thái phiên bản trước khi phát hành lại.</Banner> : null}
        {future(effectiveFrom) ? <Banner tone="info">{futureHint}</Banner> : null}
        <ErrorBanner error={Object.keys(errors).length ? null : save.error} onReload={() => { save.reset(); onClose(); }} />
        <Select label="Loại văn bản" value={kind} disabled={Boolean(draft)} onChange={(e) => setKind(e.target.value)} error={errors.kind}>
          {Object.entries(TERMS_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <TextArea label="Nội dung" maxLength={50000} disabled={!loaded || savedDraft || save.isPending} required value={content} onChange={(e) => setContent(e.target.value)} error={errors.content ? 'Nội dung quá ngắn hoặc quá dài.' : undefined} hint="Ít nhất 20 ký tự." />
        <TextInput label="Hiệu lực từ" disabled={!loaded || savedDraft || save.isPending} required type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} error={past || pastFromApi ? 'Ngày hiệu lực không được ở quá khứ.' : errors.effectiveFrom} />
      </div>
      {confirm ? (
        <ConfirmDialog title="Phát hành phiên bản này?" confirmLabel="Phát hành" kind="danger" pending={save.isPending} onConfirm={() => save.mutate(true)} onCancel={() => setConfirm(false)}>
          Phát hành không thể hoàn tác. Hãy kiểm tra nội dung và ngày hiệu lực trước khi xác nhận.
        </ConfirmDialog>
      ) : null}
    </Drawer>
  );
}
