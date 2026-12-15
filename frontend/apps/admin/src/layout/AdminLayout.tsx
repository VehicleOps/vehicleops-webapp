import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerEvents } from '@vehicleops/ui';
import { Navigate, useLocation, useSearchParams } from 'react-router';
import { BarChart3, CalendarClock, Car, Inbox, ReceiptText, TriangleAlert } from 'lucide-react';
import { AdminShell, internalApi, useInternalSession } from '@vehicleops/internal-auth';
import { BRANCH_PARAM, useBranches } from '../lib';
import type { InboxResponse } from '../types';

/** Sáu mục của Quản trị (CLAUDE.md Mục 5.3). */
const ITEMS = [
  { to: '/hop-thu', label: 'Hộp thư quyết định', icon: Inbox },
  { to: '/don', label: 'Đơn thuê', icon: ReceiptText },
  { to: '/ca', label: 'Ca làm việc', icon: CalendarClock },
  { to: '/doi-xe', label: 'Đội xe', icon: Car },
  { to: '/su-co', label: 'Sự cố', icon: TriangleAlert },
  { to: '/bao-cao', label: 'Báo cáo', icon: BarChart3 },
] as const;

export function inboxQuery(branchId: string) {
  return {
    queryKey: ['decision-inbox', branchId] as const,
    queryFn: async () => (await internalApi.get<InboxResponse>('/decision-inbox', { query: { pageSize: 100, ...(branchId && { branchId }) } })).data,
  };
}

export function AdminLayout() {
  const { state } = useInternalSession();
  const queryClient = useQueryClient();
  useServerEvents(internalApi, () => void queryClient.invalidateQueries(), state.status === 'authenticated');
  const [params, setParams] = useSearchParams();
  const branches = useBranches();
  const user = state.status === 'authenticated' ? state.user : null;
  const location = useLocation();
  const requested = params.get(BRANCH_PARAM) ?? '';
  const branchId = user?.branchIds.includes(requested) ? requested : '';
  const pending = useQuery(inboxQuery(branchId)).data?.meta.totalPending;
  if (user && requested && !branchId) {
    const next = new URLSearchParams(params);
    next.delete(BRANCH_PARAM);
    return <Navigate replace to={{ pathname: location.pathname, search: next.toString(), hash: location.hash }} />;
  }
  const scope = (user?.branchIds ?? []).map((id) => branches.data?.find((b) => b.id === id)?.name.replace(/^Chi nhánh /, '') ?? id).join(', ');
  const search = params.toString() ? `?${params.toString()}` : '';

  const branchSelect = (
    <label className="adm-branch">
      <span className="text-small text-muted">Chi nhánh</span>
      <select value={branchId} aria-label="Chi nhánh" onChange={(e) => {
        const next = new URLSearchParams(params);
        if (e.target.value) next.set(BRANCH_PARAM, e.target.value); else next.delete(BRANCH_PARAM);
        setParams(next);
      }}>
        <option value="">Tất cả chi nhánh ({user?.branchIds.length ?? 0})</option>
        {(branches.data ?? []).filter((b) => user?.branchIds.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </label>
  );

  return (
    <AdminShell title="Quản trị" roleLabel="Quản lý vận hành" search={search} extra={branchSelect} scopeNote={`Phạm vi: ${scope}`}
      items={ITEMS.map((i) => (i.to === '/hop-thu' ? { ...i, count: pending } : i))} />
  );
}
