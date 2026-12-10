import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatDate } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, ConfirmDialog, DataTable, Drawer, EmptyState, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import type { TermsVersion } from '../types';

const KIND: Record<string, string> = { RENTAL_TERMS: 'Điều khoản thuê' };
const STATUS: Record<string, { label: string; tone: 'good' | 'neutral' | 'waiting' }> = {
  CURRENT: { label: 'Hiện hành', tone: 'good' }, DRAFT: { label: 'Nháp', tone: 'waiting' }, SCHEDULED: { label: 'Chờ hiệu lực', tone: 'waiting' }, SUPERSEDED: { label: 'Cũ', tone: 'neutral' }, OLD: { label: 'Cũ', tone: 'neutral' },
};
interface PublishResult { effect?: 'IMMEDIATE' | 'SCHEDULED'; customersToReaccept?: number | null; effectiveFrom?: string }
function publishedText(r?: PublishResult): string {
  if (r?.effect === 'SCHEDULED') return `Đã phát hành, văn bản sẽ có hiệu lực từ ${r.effectiveFrom ? formatDate(r.effectiveFrom) : 'ngày hiệu lực'}. Khách sẽ được yêu cầu đồng ý lại từ ngày đó.`;
  const n = r?.customersToReaccept;
  return `Đã phát hành phiên bản mới${typeof n === 'number' ? `, ${n} khách sẽ được yêu cầu đồng ý lại` : ''}. Khách sẽ đồng ý lại khi đăng nhập lần sau.`;
}
const today = () => new Date().toISOString().slice(0, 10);

/** GD-03 Văn bản điều khoản: danh sách phiên bản, ngăn kéo soạn (lưu nháp, phát hành), phát hành không đảo ngược. */
export function TermsPage() {
  const queryClient = useQueryClient();
  const [drawer, setDrawer] = useState<TermsVersion | 'new' | null>(null);
  const [publishing, setPublishing] = useState<TermsVersion | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['terms-versions'],
    queryFn: async () => (await internalApi.get<TermsVersion[]>('/terms-versions')).data,
  });
  const publish = useMutation({
    mutationFn: async (t: TermsVersion) => {
      const cur = await internalApi.get<TermsVersion>(`/terms-versions/${t.id}`);
      return (await internalApi.post<PublishResult>(`/terms-versions/${t.id}/publish`, { ...(cur.etag && { ifMatch: cur.etag }), body: {} })).data;
    },
    onSuccess: async (r) => { setPublishing(null); setDone(publishedText(r)); await queryClient.invalidateQueries({ queryKey: ['terms-versions'] }); },
  });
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
            { key: 'k', header: 'Loại', render: (t) => KIND[t.kind] ?? 'Văn bản khác' },
            { key: 'e', header: 'Hiệu lực từ', render: (t) => formatDate(t.effectiveFrom) },
            { key: 's', header: 'Trạng thái', render: (t) => { const s = STATUS[t.status] ?? { label: 'Khác', tone: 'neutral' as const }; return <StatusBadge tone={s.tone} label={s.label} />; } },
          ]}
          actions={(t) => (t.status === 'DRAFT' ? (<><Button kind="secondary" onClick={() => setDrawer(t)}>Sửa</Button><Button kind="secondary" onClick={() => setPublishing(t)}>Phát hành</Button></>) : null)} />
      ) : null}
      {drawer ? <ComposeDrawer draft={drawer === 'new' ? null : drawer} onClose={() => setDrawer(null)} onPublished={(r) => setDone(publishedText(r))} onDrafted={() => setDone('Đã lưu bản nháp.')} /> : null}
      {publishing ? (
        <ConfirmDialog title="Phát hành phiên bản này?" confirmLabel="Phát hành" kind="danger" pending={publish.isPending} onConfirm={() => publish.mutate(publishing)} onCancel={() => { setPublishing(null); publish.reset(); }}>
          Phát hành không thể hoàn tác. Khách sẽ phải đồng ý lại khi đăng nhập lần sau.
          <ErrorBanner error={publish.error} />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

function ComposeDrawer({ draft, onClose, onDrafted, onPublished }: { draft: TermsVersion | null; onClose: () => void; onDrafted: () => void; onPublished: (r?: PublishResult) => void }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState(draft?.kind ?? 'RENTAL_TERMS');
  const [content, setContent] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(draft?.effectiveFrom ?? today());
  const [confirm, setConfirm] = useState(false);
  const [loaded, setLoaded] = useState(!draft);
  const [etag, setEtag] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ['terms-versions', draft?.id],
    enabled: Boolean(draft),
    queryFn: async () => { const r = await internalApi.get<TermsVersion>(`/terms-versions/${draft!.id}`); return { t: r.data, etag: r.etag }; },
  });
  if (detail.data && !loaded) { setContent(detail.data.t.content ?? ''); setEtag(detail.data.etag); setLoaded(true); }
  const past = effectiveFrom !== '' && effectiveFrom < today();
  const save = useMutation({
    mutationFn: async (andPublish: boolean) => {
      let id = draft?.id; let tag = etag;
      if (draft) {
        const r = await internalApi.put<TermsVersion>(`/terms-versions/${draft.id}`, { ...(tag && { ifMatch: tag }), body: { content: content.trim(), effectiveFrom } });
        tag = r.etag;
      } else {
        const r = await internalApi.post<TermsVersion>('/terms-versions', { body: { kind, content: content.trim(), effectiveFrom } });
        id = r.data.id; tag = r.etag;
      }
      if (!andPublish) return undefined;
      return (await internalApi.post<PublishResult>(`/terms-versions/${id}/publish`, { ...(tag && { ifMatch: tag }), body: {} })).data;
    },
    onSuccess: async (r, andPublish) => { await queryClient.invalidateQueries({ queryKey: ['terms-versions'] }); if (andPublish) onPublished(r); else onDrafted(); onClose(); },
    onSettled: () => setConfirm(false),
  });
  const errors = fieldErrorsOf(save.error);
  const pastFromApi = save.error instanceof ApiError && save.error.status === 400 && save.error.fieldErrors.some((f) => f.field === 'effectiveFrom' && f.code === 'MUST_NOT_BE_PAST');
  const ready = loaded && content.trim().length >= 20 && effectiveFrom !== '' && !past;
  return (
    <Drawer title={draft ? 'Sửa bản nháp' : 'Soạn phiên bản mới'} onClose={onClose} footer={<>
      <Button kind="secondary" disabled={!ready} loading={save.isPending && !confirm} loadingLabel="Đang lưu..." onClick={() => save.mutate(false)}>Lưu nháp</Button>
      <Button disabled={!ready} onClick={() => setConfirm(true)}>Phát hành</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={Object.keys(errors).length ? null : save.error} onReload={() => { save.reset(); onClose(); }} />
        <Select label="Loại văn bản" value={kind} disabled={Boolean(draft)} onChange={(e) => setKind(e.target.value)} error={errors.kind}>
          {Object.entries(KIND).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <TextArea label="Nội dung" required value={content} onChange={(e) => setContent(e.target.value)} error={errors.content ? 'Nội dung quá ngắn hoặc quá dài.' : undefined} hint="Ít nhất 20 ký tự." />
        <TextInput label="Hiệu lực từ" required type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} error={past || pastFromApi ? 'Ngày hiệu lực không được ở quá khứ.' : errors.effectiveFrom} />
      </div>
      {confirm ? (
        <ConfirmDialog title="Phát hành phiên bản này?" confirmLabel="Phát hành" kind="danger" pending={save.isPending} onConfirm={() => save.mutate(true)} onCancel={() => setConfirm(false)}>
          Phát hành không thể hoàn tác. Khách sẽ phải đồng ý lại khi văn bản có hiệu lực.
        </ConfirmDialog>
      ) : null}
    </Drawer>
  );
}
