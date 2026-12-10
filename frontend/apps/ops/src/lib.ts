import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';

/** Số giây hiện tại, tăng mỗi `everyMs`; dùng cho đếm ngược mà không gọi Date.now() khi render. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

export interface Branch { id: string; name: string }

export function useBranchName(branchId: string | undefined): string {
  const { data } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await internalApi.get<{ items: Branch[] }>('/branches', { anonymous: true })).data.items,
  });
  const name = data?.find((b) => b.id === branchId)?.name ?? branchId ?? '';
  return name.replace(/^Chi nhánh /, 'CN ');
}

/** Trạng thái mạng của trình duyệt; thao tác cần mạng bị tắt khi `false` (Mục 11.4). */
export function useOnlineNow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb);
      window.addEventListener('offline', cb);
      return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
      };
    },
    () => navigator.onLine,
  );
}

/** Giá trị `datetime-local` (giờ Việt Nam, không múi giờ) sang ISO 8601 kèm +07:00. */
export function toApiIso(local: string): string {
  return `${local}:00+07:00`;
}

export interface ReservationOutcome {
  requestId: string;
  status: 'QUEUED' | 'PROCESSING' | 'SUCCEEDED' | 'REJECTED' | 'FAILED';
  reason?: string;
  rentalOrderId?: string;
  orderStatus?: string;
  newReturnAt?: string;
  maxReturnAt?: string | null;
}

/** Thăm dò kết quả tác vụ bất đồng bộ (202 + Retry-After), tối đa 30 lần mỗi giây (Mục 11.5). */
export function useReservationOutcome(requestId: string | null) {
  const [polls, setPolls] = useState(0);
  const finished = (d: ReservationOutcome | undefined) => Boolean(d && d.status !== 'QUEUED' && d.status !== 'PROCESSING');
  const query = useQuery({
    queryKey: ['reservation-requests', requestId],
    enabled: Boolean(requestId),
    queryFn: async () => {
      setPolls((n) => n + 1);
      return (await internalApi.get<ReservationOutcome>(`/reservation-requests/${requestId}`)).data;
    },
    refetchInterval: (q) => (finished(q.state.data) || polls >= 30 ? false : 1000),
  });
  const done = finished(query.data);
  return { query, done, exhausted: !done && polls >= 30 };
}
