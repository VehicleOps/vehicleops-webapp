import { expect, test } from '@playwright/test';
import { collectConsoleErrors, internalLogin, resetDemo } from './helpers';

test.beforeEach(resetDemo);

test('Giám đốc lưu nháp, đọc lại văn bản, phát hành và kiểm tra lịch sử', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'policy', 'gd1');
  await page.getByRole('link', { name: 'Văn bản điều khoản' }).click();
  await page.getByRole('button', { name: 'Soạn phiên bản mới' }).click();
  const content = 'Khách kiểm tra tình trạng xe trước khi nhận xe tại quầy.';
  await page.getByLabel('Nội dung').fill(content);
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  await expect(page.getByText('Đã lưu bản nháp.')).toBeVisible();
  await page.getByRole('button', { name: 'Phát hành', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Phát hành phiên bản này?' });
  await expect(dialog.getByText(content)).toBeVisible();
  await dialog.getByRole('button', { name: 'Phát hành' }).click();
  await expect(page.getByText(/Đã phát hành phiên bản mới/)).toBeVisible();
  await page.getByRole('link', { name: 'Lịch sử thay đổi' }).click();
  await expect(page.getByText(/Điều khoản thuê xe · Phiên bản/).first()).toBeVisible();
  expect(errors).toEqual([]);
});
