import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime } from '@vehicleops/domain';
import { internalApi, useInternalSession } from '@vehicleops/internal-auth';
import { Button, EmptyState, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { labelOf, unitLabel } from '../labels';
import type { AuditEvent, PolicyParam } from '../types';

const PAGE = 20;
const KIND: Record<string, string> = { RENTAL_TERMS: 'Điều khoản thuê', DATA_POLICY: 'Chính sách dữ liệu' };

/** GD-04 Lịch sử thay đổi chính sách: chỉ đọc; ai đổi, khi nào, giá trị trước và sau. */
export function HistoryPage() {
  const { state } = useInternalSession();
  const me = state.status === 'authenticated' ? state.user : null;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const events = useQuery({
    queryKey: ['audit-events', 'policy'],
    queryFn: async () => (await internalApi.get<AuditEvent[]>('/audit-events')).data,
  });
  const params = useQuery({
    queryKey: ['policy-parameters', 'all'],
    queryFn: async () => (await internalApi.get<PolicyParam[]>('/policy-parameters')).data,
  });
  const inRange = (e: AuditEvent) => (!from || e.at.slice(0, 10) >= from) && (!to || e.at.slice(0, 10) <= to);
  const rows = (events.data ?? []).filter((e) => ['PolicyParameter', 'TermsVersion'].includes(e.entityType) && inRange(e)).sort((a, b) => b.at.localeCompare(a.at));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const unitOf = (key: string) => unitLabel(params.data?.find((p) => p.key === key)?.unit ?? '');
  const actor = (id: string) => (me && id === me.id ? `${me.displayName}` : id === 'SYSTEM' ? 'Hệ thống' : id);
  const value = (e: AuditEvent, v: string | null) => {
    if (v === null) return '—';
    if (e.entityType !== 'PolicyParameter') return v;
    const p = params.data?.find((q) => q.key === e.entityId);
    if (p?.valueType === 'BOOLEAN') return v === '1' ? 'Bật' : 'Tắt';
    return `${v}${unitOf(e.entityId) ? ` ${unitOf(e.entityId)}` : ''}`;
  };
  return (
    <div className="stack">
      <Link to="/tham-so" className="link">← Quay lại chính sách</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Lịch sử thay đổi chính sách</h1>
      <p className="text-muted" style={{ margin: 0 }}>Gồm thay đổi tham số chính sách, tham số AI và văn bản điều khoản. Nhật ký toàn hệ thống do Quản trị hệ thống xem.</p>
      <div className="filter-bar">
        <TextInput label="Từ ngày" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <TextInput label="Đến ngày" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
      </div>
      <ErrorBanner error={events.error} onRetry={() => void events.refetch()} />
      {events.isPending ? <SkeletonList rows={5} /> : null}
      {events.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có thay đổi trong khoảng này" body="Thử mở rộng khoảng thời gian." /> : null}
      {shown.length > 0 ? (
        <ul className="plain-list" style={{ listStyle: 'none', paddingLeft: 0 }}>
          {shown.map((e, n) => {
            const isParam = e.entityType === 'PolicyParameter';
            const lb = labelOf(e.entityId);
            return (
              <li key={`${e.at}-${n}`} className="card stack" style={{ gap: 'var(--space-1)' }}>
                <span className="text-body-strong">{isParam ? `${lb.name}${lb.symbol !== '—' ? ` (${lb.symbol})` : ''}` : `Văn bản điều khoản · ${KIND[e.entityId] ?? e.entityId}`}</span>
                <span>{isParam ? `${value(e, e.from)} → ${value(e, e.to)}` : (e.to ?? '')}</span>
                <span className="text-small text-muted">{actor(e.actor)} · {formatDateTime(e.at)}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {rows.length} thay đổi</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * PAGE >= rows.length} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
    </div>
  );
}
