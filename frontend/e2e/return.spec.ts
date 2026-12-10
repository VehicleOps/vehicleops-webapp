import { expect, test } from '@playwright/test';
import { collectConsoleErrors, drawSignature, fillGroup, internalLogin, resetDemo, scenario, URLS } from './helpers';

test.beforeEach(resetDemo);

test('NVVH nhận lại xe, lập biên bản nhận lại, khách ký, xem đối chiếu và quyết toán cọc', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  const { rentalOrderId: id } = (await scenario('in-progress')) as { rentalOrderId: string };
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));

  await page.goto(`${URLS.ops}/don/${id}`);
  await page.getByRole('link', { name: 'Nhận lại xe' }).click();

  await page.getByLabel(/^Số km hiện tại \(ODO\)/).fill('99999');
  await page.getByLabel(/^Mức nhiên liệu hoặc pin/).fill('70');
  await page.getByRole('button', { name: 'Nhận lại xe' }).click();
  await expect(page.getByText(/Đã nhận lại xe lúc/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Lập biên bản nhận lại' }).click();

  await expect(page.getByRole('heading', { name: /Biên bản nhận lại/ })).toBeVisible();
  await fillGroup(page, 'Số km (ODO)', async () => {
    const field = page.getByLabel(/^Số km hiện tại/);
    if (!(await field.inputValue())) await field.fill('99999');
  }, 1);
  await fillGroup(page, 'Nhiên liệu hoặc pin', async () => {
    const field = page.getByLabel(/^Mức nhiên liệu hoặc pin/);
    if (!(await field.inputValue())) await field.fill('70');
  }, 0);
  await fillGroup(page, 'Ngoại thất (vỏ, lốp, đèn)', async () => undefined, 4);
  await fillGroup(page, 'An toàn (phanh, còi, gương)', async () => undefined, 0);
  await fillGroup(page, 'Nội thất', async () => undefined, 0);
  await fillGroup(page, 'Giấy tờ xe và phụ kiện', async () => undefined, 0);
  await page.getByRole('button', { name: 'Hoàn tất, chuyển khách xác nhận' }).click();

  await page.getByLabel('Tôi đã xem toàn bộ biên bản và ảnh').check();
  await drawSignature(page);
  await page.getByRole('button', { name: /Đồng ý, chốt biên bản|Đồng ý và xác nhận/ }).click();

  await expect(page.getByRole('heading', { name: 'Kết quả đối chiếu' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Tiếp: quyết toán' }).click();
  await expect(page.getByRole('heading', { name: 'Quyết toán cọc' })).toBeVisible();
  await expect(page.getByText('Chưa quyết toán: biên bản nhận lại cần được khách xác nhận trước.')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('ODO nhận lại nhỏ hơn lúc giao bị máy chủ từ chối và đơn vẫn chưa nhận lại', async ({ page }) => {
  const { rentalOrderId: id } = (await scenario('in-progress')) as { rentalOrderId: string };
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.ops}/don/${id}/nhan-lai`);
  await page.getByLabel(/^Số km hiện tại \(ODO\)/).fill('1');
  await page.getByLabel(/^Mức nhiên liệu hoặc pin/).fill('70');
  const rejected = page.waitForResponse((r) => r.url().endsWith(`/rental-orders/${id}/return`) && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Nhận lại xe' }).click();
  expect((await rejected).status()).toBe(400);
  await expect(page.getByText('Số km không được nhỏ hơn số km đã ghi trước đó.')).toBeVisible();
  await expect(page.getByText(/Đã nhận lại xe lúc/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nhận lại xe' })).toBeVisible();
});
