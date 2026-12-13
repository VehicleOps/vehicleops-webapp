import { useEffect, useState } from 'react';
import { createDraftStore, createOfflineQueue } from '@vehicleops/offline';
import type { OfflineQueue, QueuedCommand } from '@vehicleops/offline';
import { internalApi } from '@vehicleops/internal-auth';
import { clearApiCache } from './pwa';

type DraftStore = ReturnType<typeof createDraftStore>;

/**
 * Hàng đợi và kho bản nháp ngoại tuyến của Tác nghiệp, mỗi tài khoản một cơ sở dữ liệu riêng
 * (`vehicleops-ops-<mã người dùng>`) để thiết bị dùng chung không lẫn dữ liệu hay gửi lệnh bằng phiên người khác.
 * `opsQueue` và `opsDrafts` luôn trỏ tới kho của tài khoản đang đăng nhập; `bindOpsUser` đổi kho khi đổi tài khoản.
 */
let boundUser = '';
let queue: OfflineQueue = createOfflineQueue({ api: internalApi, dbName: 'vehicleops-ops-anonymous' });
let drafts: DraftStore = createDraftStore('vehicleops-ops-drafts-anonymous');
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
let unsubscribe = queue.subscribe(notify);

const LAST_USER_KEY = 'vehicleops-ops-last-user';
const USERS_KEY = 'vehicleops-ops-users';

/** Mã các tài khoản từng đăng nhập trên thiết bị này, để biết có những hàng đợi nào. */
function knownUsers(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(USERS_KEY) ?? '[]');
    const last = localStorage.getItem(LAST_USER_KEY);
    return [...new Set([...(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []), ...(last ? [last] : [])])];
  } catch {
    return [];
  }
}

/** Số thao tác chưa đồng bộ (chờ hoặc lỗi) của mọi tài khoản trên thiết bị. Chỉ đếm, không đọc nội dung. */
export async function countUnsynced(): Promise<number> {
  const counts = await Promise.all(knownUsers().map((id) =>
    createOfflineQueue({ api: internalApi, dbName: `vehicleops-ops-${id}` }).commands().then((c) => c.length, () => 0)));
  return counts.reduce((sum, n) => sum + n, 0);
}

export function bindOpsUser(userId: string): void {
  if (userId === boundUser) return;
  boundUser = userId;
  // Đổi người đăng nhập trên cùng thiết bị: xóa dữ liệu tham chiếu đã lưu của người trước (hàng đợi giữ nguyên, Mục 19.13).
  try {
    const last = localStorage.getItem(LAST_USER_KEY);
    if (last && last !== userId) void clearApiCache();
    localStorage.setItem(USERS_KEY, JSON.stringify([...new Set([...knownUsers(), userId])]));
    localStorage.setItem(LAST_USER_KEY, userId);
  } catch { /* trình duyệt chặn localStorage: bỏ qua */ }
  unsubscribe();
  queue = createOfflineQueue({ api: internalApi, dbName: `vehicleops-ops-${userId}` });
  drafts = createDraftStore(`vehicleops-ops-drafts-${userId}`);
  unsubscribe = queue.subscribe(notify);
  notify();
}

export const opsQueue: OfflineQueue = new Proxy({} as OfflineQueue, {
  get: (_t, key: string) => (key === 'subscribe' ? (fn: () => void) => { listeners.add(fn); return () => void listeners.delete(fn); } : (queue as unknown as Record<string, unknown>)[key]),
});

/** Bản nháp biên bản (TN-12e): đóng và mở lại ứng dụng vẫn còn. */
export const opsDrafts: DraftStore = new Proxy({} as DraftStore, {
  get: (_t, key: string) => (drafts as unknown as Record<string, unknown>)[key],
});

/** Lệnh đang chờ hoặc đã lỗi của một bản ghi, cập nhật theo hàng đợi. */
export function useQueuedCommands(recordKey?: string): QueuedCommand[] {
  const [list, setList] = useState<QueuedCommand[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => void opsQueue.commands().then((all) => active && setList(recordKey === undefined ? all : all.filter((c) => c.recordKey === recordKey)), () => undefined);
    load();
    const off = opsQueue.subscribe(load);
    return () => {
      active = false;
      off();
    };
  }, [recordKey]);
  return list;
}

/** Mọi lệnh còn trong hàng đợi (chờ hoặc lỗi), cho OV-sync (`SyncQueueList`). */
export function useAllQueued(): QueuedCommand[] {
  const [list, setList] = useState<QueuedCommand[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => void opsQueue.commands().then((all) => active && setList(all), () => undefined);
    load();
    const off = opsQueue.subscribe(load);
    return () => {
      active = false;
      off();
    };
  }, []);
  return list;
}
