import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import type { Branch, ListResponse } from './types';

export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

export function useOnlineNow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb);
      window.addEventListener('offline', cb);
      return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
    },
    () => navigator.onLine,
  );
}

export function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await internalApi.get<ListResponse<Branch>>('/branches', { anonymous: true })).data.items,
  });
}

/** Bộ lọc chi nhánh nằm trong URL (`?branch=`), rỗng là tất cả chi nhánh được gán (Mục 7.4). */
export const BRANCH_PARAM = 'branch';

export interface RequestOutcome { requestId: string; status: 'QUEUED' | 'PROCESSING' | 'SUCCEEDED' | 'REJECTED' | 'FAILED'; reason?: string; rentalOrderId?: string; orderStatus?: string }

/** Thăm dò kết quả tác vụ bất đồng bộ (202 + Retry-After), tối đa 30 lần mỗi giây (Mục 11.5). */
export function useRequestOutcome(requestId: string | null) {
  const [polls, setPolls] = useState(0);
  const finished = (d: RequestOutcome | undefined) => Boolean(d && d.status !== 'QUEUED' && d.status !== 'PROCESSING');
  const query = useQuery({
    queryKey: ['reservation-requests', requestId],
    enabled: Boolean(requestId),
    queryFn: async () => {
      setPolls((n) => n + 1);
      return (await internalApi.get<RequestOutcome>(`/reservation-requests/${requestId}`)).data;
    },
    refetchInterval: (q) => (finished(q.state.data) || polls >= 30 ? false : 1000),
  });
  return { outcome: query.data, done: finished(query.data), exhausted: !finished(query.data) && polls >= 30 };
}
