import { expect, test } from '@playwright/test';
import { collectConsoleErrors, customerLogin, resetDemo, URLS } from './helpers';

test.beforeEach(resetDemo);

function localInput(daysAhead: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, 0, 0, 0);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`;
}

test('khách tìm xe, đặt xe, ký hợp đồng và đặt cọc qua VNPay giả lập', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await customerLogin(page, 'kh1');
  await expect(page).not.toHaveURL(/dang-nhap/);

  const q = new URLSearchParams({ branch: 'CN-Q1', from: localInput(3, 9), to: localInput(4, 9) });
  await page.goto(`${URLS.customer}/tim-xe?${q}`);
  await page.locator('a.model-card').first().click();

  await page.getByRole('button', { name: 'Đặt xe', exact: true }).click();
  await page.getByRole('button', { name: 'Gửi yêu cầu đặt xe' }).click();

  const sign = page.getByRole('link', { name: 'Ký hợp đồng và đặt cọc' });
  await expect(sign).toBeVisible({ timeout: 20_000 });
  await sign.click();

  await page.getByLabel('Tôi đã đọc và đồng ý với hợp đồng thuê xe.').check();
  await page.getByRole('button', { name: 'Đồng ý hợp đồng' }).click();
  await page.getByRole('button', { name: 'Thanh toán qua VNPay' }).click();

  await page.getByRole('link', { name: 'Thanh toán thành công' }).click();
  await expect(page.getByText(/Đặt cọc thành công|đã giữ chỗ|Đã đặt cọc/i).first()).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('khách đọc được toàn văn điều khoản ở màn hợp đồng', async ({ page }) => {
  const id = await (await import('./helpers')).createDepositedOrder(2, 2, 'kh1').catch(() => null);
  expect(id).toBeTruthy();
  await customerLogin(page, 'kh1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.customer}/tai-khoan/dong-y`);
  await page.getByText(/^Đọc toàn văn điều khoản/).click();
  await expect(page.getByText(/Điều khoản thuê xe và xử lý dữ liệu cá nhân/)).toBeVisible();
});
