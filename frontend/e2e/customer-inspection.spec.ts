import { expect, test } from '@playwright/test';
import { collectConsoleErrors, customerLogin, resetDemo, scenario, URLS } from './helpers';

test.beforeEach(resetDemo);

test('khách mở biên bản bàn giao của đơn đang thuê từ chi tiết đơn (chỉ xem)', async ({ page }) => {
  const { rentalOrderId } = (await scenario('in-progress')) as { rentalOrderId: string };
  const errors = collectConsoleErrors(page);
  await customerLogin(page, 'kh1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.customer}/don/${rentalOrderId}`);
  await page.getByRole('link', { name: 'Xem biên bản' }).click();
  await expect(page).toHaveURL(new RegExp(`/don/${rentalOrderId}/bien-ban$`));
  await expect(page.getByRole('heading', { name: 'Biên bản bàn giao' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Số km (ODO)' })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('đơn chưa có biên bản thì không có nút Xem biên bản', async ({ page }) => {
  await scenario('pending-approval');
  await customerLogin(page, 'kh2');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.customer}/don`);
  await expect(page.getByRole('link', { name: 'Xem biên bản' })).toHaveCount(0);
});

test('khách khác không đọc được biên bản của đơn người khác', async () => {
  const { rentalOrderId } = (await scenario('in-progress')) as { rentalOrderId: string };
  const order = await (await fetch(`http://localhost:3000/api/v1/rental-orders/${rentalOrderId}`, { headers: { Authorization: 'Bearer kh1' } })).json() as { handoverInspectionId: string };
  const other = await fetch(`http://localhost:3000/api/v1/inspections/${order.handoverInspectionId}`, { headers: { Authorization: 'Bearer kh2' } });
  expect(other.status).toBe(403);
});
