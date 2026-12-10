/** Tên kho cache dữ liệu tham chiếu của service worker (khớp `vite.config.ts`). */
export const API_CACHE = 'ops-api';

/** Xóa dữ liệu đã cache khi đăng xuất để người dùng kế tiếp trên cùng thiết bị không thấy dữ liệu của người trước. */
export async function clearApiCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await caches.delete(API_CACHE).catch(() => false);
}
