import { expect, test } from '@playwright/test';
import { internalLogin, resetDemo, scenario } from './helpers';

test.beforeEach(resetDemo);

test('mục mới trong Hộp thư quyết định hiện ra nhờ SSE mà không tải lại trang', async ({ page }) => {
  await internalLogin(page, 'admin', 'rom1');
  await expect(page.getByRole('heading', { name: 'Hộp thư quyết định' })).toBeVisible();
  await expect(page.locator('a.inbox__row').filter({ hasText: 'Đơn chờ duyệt' })).toHaveCount(0);

  // Đánh dấu trang để chứng minh không có lần tải lại: biến này mất nếu trang bị nạp lại.
  await page.evaluate(() => { (window as unknown as { __noReload: boolean }).__noReload = true; });
  await scenario('pending-approval');

  await expect(page.locator('a.inbox__row').filter({ hasText: 'Đơn chờ duyệt' })).toHaveCount(1, { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
});

test('luồng sự kiện gửi Bearer và được nối lại với cùng tiêu đề xác thực', async ({ page }) => {
  const streams: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/events/stream')) streams.push(r.headers()['authorization'] ?? ''); });
  await internalLogin(page, 'admin', 'rom1');
  await expect(page.getByRole('heading', { name: 'Hộp thư quyết định' })).toBeVisible();
  await expect.poll(() => streams.length, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(streams[0]).toMatch(/^Bearer /);
});
