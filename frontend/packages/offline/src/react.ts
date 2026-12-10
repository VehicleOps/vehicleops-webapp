import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { OfflineQueue } from './queue';

/**
 * Theo dõi hàng đợi: số mục chờ, và đồng bộ khi mở ứng dụng, khi có sự kiện `online`, rồi theo chu kỳ
 * khi ứng dụng mở (mặc định 30 giây). Không dựa vào Background Sync vì iOS không hỗ trợ (Mục 11.4).
 */
export function useSyncQueue(queue: OfflineQueue, intervalMs = 30_000) {
  const [pending, setPending] = useState(0);
  const online = useSyncExternalStore(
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

  // Trình duyệt chặn IndexedDB (chế độ riêng tư cũ): coi như không có gì chờ, không làm vỡ giao diện.
  const refresh = useCallback(() => void queue.pendingCount().then(setPending, () => setPending(0)), [queue]);
  const sync = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      await queue.flush();
    } catch {
      // lỗi không lường trước ở một lần đồng bộ; lần sau thử lại
    } finally {
      refresh();
    }
  }, [queue, refresh]);

  useEffect(() => {
    refresh();
    const unsub = queue.subscribe(refresh);
    return unsub;
  }, [queue, refresh]);

  useEffect(() => {
    if (!online) return;
    void sync();
    const t = setInterval(() => void sync(), intervalMs);
    return () => clearInterval(t);
  }, [online, sync, intervalMs]);

  return { pending, online, sync };
}
