import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatDate } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, Checkbox, EmptyState, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { TOPICS, crossMessage, labelOf, unitLabel } from '../labels';
import type { PolicyParam } from '../types';

const today = () => new Date().toISOString().slice(0, 10);

/** Kiểm tra một giá trị trong miền (GD-01b). Trả thông báo lỗi hoặc undefined. */
export function rangeError(p: PolicyParam, draft: string): string | undefined {
  if (draft.trim() === '') return 'Nhập giá trị.';
  const n = Number(draft);
  if (!Number.isFinite(n)) return 'Giá trị phải là số.';
  if (n < p.min || n > p.max) return `Giá trị phải từ ${p.min} đến ${p.max}${unitLabel(p.unit) ? ` ${unitLabel(p.unit)}` : ''}.`;
  return undefined;
}

/**
 * GD-01 và GD-02: bảng tham số theo chủ đề, sửa nhiều ô rồi lưu một lần với ngày hiệu lực.
 * Danh sách không kèm ETag, nên trước khi ghi đọc lại từng tham số đã sửa và coi là xung đột nếu `version` đã đổi.
 */
export function ParamsPage({ group }: { group: 'BUSINESS' | 'AI' }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['policy-parameters', 'all'],
    queryFn: async () => (await internalApi.get<PolicyParam[]>('/policy-parameters')).data,
  });
  const params = (query.data ?? []).filter((p) => p.group === group);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [effectiveFrom, setEffectiveFrom] = useState(today());
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const draftOf = (p: PolicyParam) => drafts[p.key] ?? String(p.value);
  const changed = params.filter((p) => drafts[p.key] !== undefined && Number(drafts[p.key]) !== p.value);
  const clientErrors: Record<string, string> = {};
  for (const p of changed) { const e = rangeError(p, draftOf(p)); if (e) clientErrors[p.key] = e; }
  const m = changed.find((p) => p.key === 'M'); const x = changed.find((p) => p.key === 'X');
  const next = (k: string) => { const p = params.find((q) => q.key === k); return p ? Number(draftOf(p)) : undefined; };
  if ((m || x) && next('M') !== undefined && next('X') !== undefined && next('M')! >= next('X')!) clientErrors[m ? 'M' : 'X'] = crossMessage('M');
  const pastDate = effectiveFrom !== '' && effectiveFrom < today();
  const dirty = changed.length > 0;
  const valid = dirty && Object.keys(clientErrors).length === 0 && effectiveFrom !== '' && !pastDate;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = useMutation({
    mutationFn: async () => {
      setServerErrors({}); setSaved(false);
      for (const p of changed) {
        const fresh = await internalApi.get<PolicyParam>(`/policy-parameters/${p.key}`);
        if (fresh.data.version !== p.version) throw new ApiError(412, { status: 412, code: 'VERSION_CONFLICT' });
        await internalApi.put(`/policy-parameters/${p.key}`, { ...(fresh.etag && { ifMatch: fresh.etag }), body: { value: Number(draftOf(p)), effectiveFrom } });
      }
    },
    onSuccess: async () => { setDrafts({}); setSaved(true); await queryClient.invalidateQueries({ queryKey: ['policy-parameters'] }); await queryClient.invalidateQueries({ queryKey: ['audit-events'] }); },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 422) {
        const errs: Record<string, string> = {};
        for (const f of e.fieldErrors) { const t = f['target']; const l = f['limit']; if (typeof t === 'string') errs[t] = crossMessage(t, typeof l === 'number' ? l : undefined); }
        setServerErrors(errs);
      }
      void queryClient.invalidateQueries({ queryKey: ['policy-parameters'] });
    },
  });
  const apiField = save.error instanceof ApiError && save.error.status === 400 ? save.error.fieldErrors : [];
  const showError = (k: string) => clientErrors[k] ?? serverErrors[k] ?? (apiField.length && changed.some((p) => p.key === k) ? 'Giá trị không hợp lệ.' : undefined);
  const hasInvalid = Object.keys(clientErrors).length > 0 || Object.keys(serverErrors).length > 0;

  const topics = group === 'AI' ? ['AI'] : TOPICS.filter((t) => params.some((p) => labelOf(p.key).topic === t));
  return (
    <div className="stack">
      <div className="row row--between">
        <TextInput label="Hiệu lực từ" type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} error={pastDate ? 'Ngày hiệu lực không được ở quá khứ.' : undefined} />
        <Button disabled={!valid} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu thay đổi</Button>
      </div>
      {saved ? <Banner tone="good">Đã lưu, áp dụng cho đơn tạo sau thời điểm hiệu lực.</Banner> : null}
      {hasInvalid ? <Banner tone="attention">Có giá trị chưa hợp lệ. Sửa các ô được đánh dấu rồi lưu lại.</Banner> : null}
      <ErrorBanner error={save.error instanceof ApiError && (save.error.status === 400 || save.error.status === 422) ? null : save.error} onReload={() => { save.reset(); setDrafts({}); void query.refetch(); }} onRetry={() => save.mutate()} />
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={5} /> : null}
      {query.isSuccess && params.length === 0 ? <EmptyState title="Chưa có tham số" body="Máy chủ chưa trả tham số nào cho nhóm này." /> : null}
      {topics.map((topic) => {
        const rows = params.filter((p) => group === 'AI' || labelOf(p.key).topic === topic);
        if (!rows.length) return null;
        return (
          <section key={topic} className="card stack" aria-label={group === 'AI' ? 'Tham số AI' : topic}>
            {group === 'AI' ? null : <h2 className="text-h2" style={{ margin: 0 }}>{topic}</h2>}
            {rows.map((p) => {
              const lb = labelOf(p.key); const err = showError(p.key);
              return (
                <div key={p.key} className="param-row">
                  <div>
                    <span className="text-body-strong">{lb.name}</span>{lb.symbol !== '—' ? <span className="text-muted"> ({lb.symbol})</span> : null}
                    <div className="text-small text-muted">
                      {p.valueType === 'BOOLEAN' ? 'Bật hoặc tắt' : `Miền ${p.min} đến ${p.max}${unitLabel(p.unit) ? ` ${unitLabel(p.unit)}` : ''}`}
                      {p.effectiveFrom ? ` · hiệu lực từ ${formatDate(p.effectiveFrom)}` : ''}
                    </div>
                  </div>
                  {p.valueType === 'BOOLEAN' ? (
                    <Checkbox label={lb.name} checked={Number(draftOf(p)) === 1} onChange={(e) => { setSaved(false); setDrafts((d) => ({ ...d, [p.key]: e.target.checked ? '1' : '0' })); }} />
                  ) : (
                    <TextInput label={`Giá trị: ${lb.name}`} type="number" step="any" value={draftOf(p)} error={err}
                      hint={unitLabel(p.unit) || undefined}
                      onChange={(e) => { setSaved(false); setServerErrors({}); setDrafts((d) => ({ ...d, [p.key]: e.target.value })); }} />
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
