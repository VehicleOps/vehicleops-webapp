import { expect, test } from '@playwright/test';
import { collectConsoleErrors, internalLogin, resetDemo } from './helpers';

test.beforeEach(resetDemo);

test('ROM đăng nhập vào Hộp thư quyết định', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'admin', 'rom1');
  await expect(page.getByRole('heading', { name: 'Hộp thư quyết định' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Giám đốc vào Chính sách, tham số', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'policy', 'gd1');
  await expect(page.getByRole('heading', { name: 'Chính sách, tham số' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('IT Admin vào danh sách tài khoản', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'system', 'it1');
  await expect(page.getByRole('heading', { name: 'Tài khoản' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('NVVH đăng nhập vào Ca của tôi', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'ops', 'nvvh-q1');
  await expect(page.getByText('Đang mở trong ca')).toBeVisible();
  expect(errors).toEqual([]);
});

test('sai mật khẩu hiện banner chung', async ({ page }) => {
  await page.goto('http://localhost:5173');
  await page.getByLabel('Tên đăng nhập hoặc email').fill('rom1@vehicleops.local');
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill('sai-mat-khau-123456');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByText('Tên đăng nhập hoặc mật khẩu chưa đúng')).toBeVisible();
});

test('token khách không dùng được ở ứng dụng nội bộ', async ({ page }) => {
  await internalLogin(page, 'admin', 'kh1');
  await expect(page.getByRole('heading', { name: 'Hộp thư quyết định' })).toHaveCount(0);
});
