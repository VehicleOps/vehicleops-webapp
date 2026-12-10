import { expect, test } from '@playwright/test';
import { collectConsoleErrors, internalLogin, resetDemo, scenario, URLS } from './helpers';

test.beforeEach(resetDemo);

test('NVVH mở đơn đang thuê và bắt đầu nhận lại xe', async ({ page }) => {
  const { rentalOrderId } = (await scenario('in-progress')) as { rentalOrderId: string };
  const errors = collectConsoleErrors(page);
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.ops}/don/${rentalOrderId}`);
  await expect(page.getByText(rentalOrderId).first()).toBeVisible();
  await expect(page.getByText('Đang thuê').first()).toBeVisible();
  await page.getByRole('link', { name: 'Nhận lại xe' }).click();
  await expect(page).toHaveURL(new RegExp(`/don/${rentalOrderId}/nhan-lai`));
  expect(errors).toEqual([]);
});

test('Việc hôm nay hiện đơn đang thuê của chi nhánh', async ({ page }) => {
  await scenario('in-progress');
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.goto(`${URLS.ops}/viec-hom-nay`);
  await expect(page.getByRole('heading', { name: /Việc hôm nay|Nhận lại|Giao xe/ }).first()).toBeVisible();
});
