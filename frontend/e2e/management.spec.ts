import { expect, test } from '@playwright/test';
import { collectConsoleErrors, internalLogin, resetDemo, scenario } from './helpers';

test.beforeEach(resetDemo);

test('ROM duyệt đơn chờ duyệt trong Hộp thư quyết định', async ({ page }) => {
  await scenario('pending-approval');
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'admin', 'rom1');
  const rows = page.locator('a.inbox__row');
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  await rows.first().click();
  await page.getByRole('button', { name: 'Duyệt đơn' }).click();
  await expect(page.getByText('Đã duyệt đơn. Khách nhận thông báo để ký hợp đồng và đặt cọc.')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(rows).toHaveCount(before - 1);
  expect(errors).toEqual([]);
});

test('Giám đốc đổi hạn khiếu nại trong miền cho phép', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'policy', 'gd1');
  const field = page.getByLabel('Giá trị: Hạn khiếu nại kết quả sự cố');
  await expect(field).toBeVisible();
  await field.fill('6');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu, áp dụng cho đơn tạo sau thời điểm hiệu lực.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Giám đốc bị máy chủ chặn khi vi phạm ràng buộc chéo', async ({ page }) => {
  await internalLogin(page, 'policy', 'gd1');
  await page.getByLabel('Giá trị: Hạn khiếu nại kết quả sự cố').fill('10');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu, áp dụng cho đơn tạo sau thời điểm hiệu lực.')).toHaveCount(0);
  await expect(page.getByText(/thời gian giữ cọc/i).first()).toBeVisible();
});

test('Giám đốc không lưu được giá trị ngoài miền', async ({ page }) => {
  await internalLogin(page, 'policy', 'gd1');
  await page.getByLabel('Giá trị: Hạn khiếu nại kết quả sự cố').fill('99');
  await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
});

test('IT Admin tạo tài khoản nội bộ và máy chủ cấp mã nhân viên', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'system', 'it1');
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Họ tên').fill('Bùi Kiên');
  await drawer.getByLabel('Email').fill('bui.kien@vehicleops.local');
  await drawer.getByLabel('Điện thoại').fill('0900000123');
  await drawer.getByLabel('Nhân viên vận hành').check();
  await drawer.getByLabel('Chi nhánh Quận 1').check();
  await drawer.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(drawer.getByRole('button', { name: 'Gửi liên kết' })).toBeVisible();
  await drawer.getByRole('button', { name: 'Quay lại' }).click();
  await page.getByLabel('Lọc theo vai trò').selectOption('NVVH');
  await expect(page.getByText('Bùi Kiên').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/NV-\d{4}/).first()).toBeVisible();
  expect(errors).toEqual([]);
});
