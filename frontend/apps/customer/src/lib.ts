import { ApiError, NetworkError } from '@vehicleops/api-client';
import { fieldErrorMessage } from '@vehicleops/domain';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Order } from './api/types';

export function cancelledForExpiredHold(order: Pick<Order, 'status' | 'cancelReason'>): boolean {
  return order.status === 'CANCELLED' &&
    (order.cancelReason === 'HOLD_EXPIRED' || order.cancelReason === 'Hết thời hạn giữ chỗ chờ đặt cọc');
}

/** Gom lỗi theo trường của một ApiError 400 thành bản đồ trường → thông báo. */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const map: Record<string, string> = {};
  for (const e of error.fieldErrors) map[e.field] ??= fieldErrorMessage(e);
  return map;
}

/** Lỗi kết nối hoặc máy chủ (mẫu "Mất kết nối" ở Mục 6.9). */
export function isConnectionProblem(error: unknown): boolean {
  return error instanceof NetworkError || (error instanceof ApiError && error.status >= 500);
}

/**
 * Đếm ngược số giây còn lại; dùng cho `Retry-After` (Mục 13.1, dòng 429).
 * `restartKey` đổi giá trị thì đếm lại từ đầu, kể cả khi số giây giống lần trước.
 */
export function useCountdown(initialSeconds: number | null, restartKey?: unknown): number {
  const start = initialSeconds ?? 0;
  const [state, setState] = useState({ key: restartKey, left: start });
  if (state.key !== restartKey) setState({ key: restartKey, left: start });
  useEffect(() => {
    if (state.left <= 0) return;
    const timer = setTimeout(() => setState((s) => ({ ...s, left: s.left - 1 })), 1000);
    return () => clearTimeout(timer);
  }, [state.left]);
  return state.left;
}

/** Số ảnh tối đa mỗi lần gửi sự cố hoặc khiếu nại (CLAUDE.md Mục 19.10). */
export const MAX_PHOTOS = 6;

/** Mã điều kiện của lỗi 422 `GUARD_FAILED` (`errors[].code`). */
export function guardCodes(error: unknown): string[] {
  return error instanceof ApiError ? error.fieldErrors.map((e) => e.code).filter((c): c is string => Boolean(c)) : [];
}

/** Số giây còn lại tới một thời điểm ISO (không âm); cập nhật mỗi giây. */
export function useSecondsUntil(iso: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000)) : null;
}

export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Thăm dò một tài nguyên cho đến khi `isDone` đúng hoặc hết `maxPolls` lần (Mục 11.5).
 * Hết lần mà chưa xong thì `exhausted` đúng để màn chuyển sang "kiểm tra lại sau".
 */
export function usePolling<T>(options: {
  queryKey: readonly unknown[];
  fetcher: () => Promise<T>;
  isDone: (data: T) => boolean;
  maxPolls: number;
  intervalMs: number;
}) {
  const { queryKey, fetcher, isDone, maxPolls, intervalMs } = options;
  const [polls, setPolls] = useState(0);
  const query = useQuery({
    queryKey,
    gcTime: 0,
    queryFn: async () => {
      const data = await fetcher();
      setPolls((n) => n + 1);
      return data;
    },
    refetchInterval: (q) => (q.state.data && isDone(q.state.data) ? false : intervalMs),
  });
  const done = query.data ? isDone(query.data) : false;
  const exhausted = !done && polls >= maxPolls;
  return { query, done, exhausted, restart: () => { setPolls(0); void query.refetch(); } };
}

// Báo sự cố là lệnh tạo mới, API đơn thuê chưa liệt kê trong allowedActions.
export function canReportIncident(status: string): boolean {
  return status === 'IN_PROGRESS' || status === 'OVERDUE';
}
