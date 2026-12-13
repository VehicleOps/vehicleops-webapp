import { expect, test } from '@playwright/test';
import { collectConsoleErrors, internalLogin, resetDemo, scenario } from './helpers';

test.beforeEach(resetDemo);

test('ROM lọc công nợ quá hạn từ Đơn thuê, xóa nợ rồi tra lại quyết định', async ({ page }) => {
  await scenario('debt');
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'admin', 'rom1');
  await page.getByRole('link', { name: 'Đơn thuê', exact: true }).click();
  await page.getByRole('button', { name: 'Tiền cọc và công nợ' }).click();
  const filter = page.getByLabel('Trạng thái cọc');
  await filter.selectOption('overdue');
  const details = page.getByRole('button', { name: 'Xem chi tiết' });
  await details.click();
  await page.getByRole('button', { name: 'Xác nhận xóa nợ' }).click();
  const dialog = page.getByRole('dialog');
  const reason = 'Không thể liên hệ khách để thu hồi';
  await dialog.getByLabel(/Lý do xóa nợ/).fill(reason);
  await dialog.getByRole('button', { name: 'Xóa nợ' }).click();
  await expect(page.getByText(reason)).toBeVisible();
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByText('Không có khoản cọc phù hợp')).toBeVisible();
  await filter.selectOption('WRITTEN_OFF');
  await details.click();
  await expect(page.getByText(reason)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận xóa nợ' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
