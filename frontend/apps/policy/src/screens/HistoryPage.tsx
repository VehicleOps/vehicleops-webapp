import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatDate, formatDateTime } from '@vehicleops/domain';
import { internalApi, useInternalSession } from '@vehicleops/internal-auth';
import { Button, EmptyState, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { TERMS_KINDS, labelOf, unitLabel } from '../labels';
import type { AuditEvent, PolicyParam, TermsVersion } from '../types';

const PAGE = 20;

/** GD-04 Lịch sử thay đổi chính sách: chỉ đọc; ai đổi, khi nào, giá trị trước và sau. */
export function HistoryPage() {
  const { state } = useInternalSession();
  const me = state.status === 'authenticated' ? state.user : null;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const invalidRange = !!from && !!to && from > to;
  const events = useQuery({
    queryKey: ['audit-events', 'policy', page, from, to],
    enabled: !invalidRange,
    queryFn: async () => (await internalApi.get<{ items: AuditEvent[]; meta: { total: number } }>('/audit-events', {
      query: { page, pageSize: PAGE, entityType: 'PolicyParameter,PolicyVersion,TermsVersion', ...(from && { from }), ...(to && { to }) },
    })).data,
  });
  const rows = events.data?.items.filter((e) => ['PolicyParameter', 'PolicyVersion', 'TermsVersion'].includes(e.entityType)) ?? [];
  const total = events.data?.meta.total ?? 0;
  const terms = useQuery({
    queryKey: ['terms-versions'],
    enabled: rows.some((e) => e.entityType !== 'PolicyParameter'),
    queryFn: async () => (await internalApi.get<TermsVersion[]>('/terms-versions')).data,
  });
  const params = useQuery({
    queryKey: ['policy-parameters', 'all'],
    queryFn: async () => (await internalApi.get<PolicyParam[]>('/policy-parameters')).data,
  });
  const unitOf = (key: string) => unitLabel(params.data?.find((p) => p.key === key)?.unit ?? '');
  const actor = (e: AuditEvent) => e.actorName ?? (me && e.actor === me.id ? me.displayName : !e.actor || e.actor === 'SYSTEM' ? 'Hệ thống' : 'Chưa có tên');
  const value = (e: AuditEvent, v: string | null) => {
    if (v === null) return '—';
    if (e.entityType !== 'PolicyParameter') return v;
    const p = params.data?.find((q) => q.key === e.entityId);
    if (p?.valueType === 'BOOLEAN') return Number(v) === 1 ? 'Bật' : 'Tắt';
    return `${v}${unitOf(e.entityId) ? ` ${unitOf(e.entityId)}` : ''}`;
  };
  return (
    <div className="stack">
      <Link to="/tham-so" className="link">← Quay lại chính sách</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Lịch sử thay đổi chính sách</h1>
      <p className="text-muted" style={{ margin: 0 }}>Gồm thay đổi tham số chính sách, tham số AI và văn bản điều khoản. Nhật ký toàn hệ thống do Quản trị hệ thống xem.</p>
      <div className="filter-bar">
        <TextInput label="Từ ngày" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <TextInput label="Đến ngày" error={invalidRange ? 'Ngày kết thúc phải từ ngày bắt đầu trở đi.' : undefined} type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
      </div>
      <ErrorBanner error={events.error} onRetry={() => void events.refetch()} />
      <ErrorBanner error={params.error} onRetry={() => void params.refetch()} />
      <ErrorBanner error={terms.error} onRetry={() => void terms.refetch()} />
      {events.isLoading ? <SkeletonList rows={5} /> : null}
      {events.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có thay đổi trong khoảng này" body="Thử mở rộng khoảng thời gian." /> : null}
      {rows.length > 0 ? (
        <ul className="plain-list" style={{ listStyle: 'none', paddingLeft: 0 }}>
          {rows.map((e, n) => {
            const isParam = e.entityType === 'PolicyParameter';
            const lb = labelOf(e.entityId);
            const doc = isParam ? undefined : terms.data?.find((t) => t.id === e.entityId);
            return (
              <li key={`${e.at}-${n}`} className="card stack" style={{ gap: 'var(--space-1)' }}>
                <span className="text-body-strong">{isParam ? `${lb.name}${lb.symbol !== '—' ? ` (${lb.symbol})` : ''}` : doc ? `${TERMS_KINDS[doc.kind] ?? 'Văn bản điều khoản'} · Phiên bản ${doc.version}` : 'Văn bản điều khoản'}</span>
                <span>{isParam ? `${value(e, e.from)} → ${value(e, e.to)}` : `Đã phát hành${doc?.effectiveFrom ? ` · Hiệu lực từ ${formatDate(doc.effectiveFrom)}` : ''}`}</span>
                <span className="text-small text-muted">{actor(e)} · {formatDateTime(e.at)}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} thay đổi</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * PAGE >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
    </div>
  );
}
