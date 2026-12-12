import { expect, test } from '@playwright/test';
import { collectConsoleErrors, createDepositedOrder, customerLogin, drawSignature, fillGroup, internalLogin, resetDemo, samplePng, settle, URLS } from './helpers';

test.beforeEach(resetDemo);

test('NVVH giao xe: kiểm tra, giấy tờ, biên bản sáu nhóm, khách ký xác nhận, đơn sang đang thuê', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  const id = await createDepositedOrder(1);
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));

  await page.goto(`${URLS.ops}/don/${id}`);
  await page.getByRole('link', { name: 'Bắt đầu giao xe' }).click();
  await expect(page.getByText('Khách đã chấp nhận hợp đồng')).toBeVisible();
  await expect(page.getByText('Đã giữ cọc')).toBeVisible();
  await page.getByRole('button', { name: /Tiếp: kiểm tra giấy tờ/ }).click();

  const files = page.locator('input[type=file]');
  await files.nth(0).setInputFiles(samplePng());
  await files.nth(2).setInputFiles(samplePng());
  await page.getByLabel(/^Hạn GPLX/).fill('2030-12-31');
  await page.getByLabel(/^Số CCCD/).fill('079204001234');
  await page.getByLabel(/^Số GPLX/).fill('790123456789');
  await page.getByLabel(/^Hạng GPLX/).selectOption('B');
  await page.getByLabel('CCCD khớp với người nhận xe').check();
  await expect(page.getByText('Đã tải lên')).toHaveCount(2);
  await page.getByRole('button', { name: 'Tiếp: lập biên bản' }).click();

  await expect(page.getByRole('heading', { name: 'Biên bản bàn giao' })).toBeVisible();
  await fillGroup(page, 'Số km (ODO)', () => page.getByLabel(/^Số km hiện tại/).fill('12500'), 1);
  await fillGroup(page, 'Nhiên liệu hoặc pin', () => page.getByLabel(/^Mức nhiên liệu hoặc pin/).fill('80'), 0);
  await fillGroup(page, 'Ngoại thất (vỏ, lốp, đèn)', async () => undefined, 4);
  await fillGroup(page, 'An toàn (phanh, còi, gương)', async () => undefined, 0);
  await fillGroup(page, 'Nội thất', async () => undefined, 0);
  await fillGroup(page, 'Giấy tờ xe và phụ kiện', async () => undefined, 0);
  await expect(page.getByText('Nhóm đã lưu: 6/6')).toBeVisible();
  await page.getByRole('button', { name: 'Hoàn tất, chuyển khách xác nhận' }).click();

  // Trao máy cho khách: không ký thì chưa chốt được.
  await expect(page.getByRole('heading', { name: /xác nhận/i }).first()).toBeVisible({ timeout: 20_000 });
  const confirm = page.getByRole('button', { name: /Đồng ý, chốt biên bản|Đồng ý và xác nhận/ });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Tôi đã xem toàn bộ biên bản và ảnh').check();
  await expect(confirm).toBeDisabled();
  await drawSignature(page);
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(page.getByText(/Đã bàn giao xe/)).toBeVisible({ timeout: 20_000 });
  await page.goto(`${URLS.ops}/don/${id}`);
  await settle(page);
  await expect(page.getByText('Đang thuê').first()).toBeVisible();
  expect(errors).toEqual([]);

  // Khách chủ đơn xem được biên bản và mở được ảnh do NVVH chụp; khách khác không đọc được (403).
  const guest = await page.context().browser()!.newContext();
  const customer = await guest.newPage();
  await customerLogin(customer, 'kh1');
  await customer.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await customer.goto(`${URLS.customer}/don/${id}/bien-ban`);
  const odoSection = customer.getByRole('region', { name: 'Số km (ODO)' });
  await expect(odoSection.getByText('12.500 km')).toBeVisible();
  await odoSection.getByRole('button', { name: 'Ảnh 1' }).click();
  const photo = odoSection.getByRole('img', { name: 'Ảnh 1' });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  const inspectionId = ((await (await fetch(`http://localhost:3000/api/v1/rental-orders/${id}`, { headers: { Authorization: 'Bearer kh1' } })).json()) as { handoverInspectionId: string }).handoverInspectionId;
  expect((await fetch(`http://localhost:3000/api/v1/inspections/${inspectionId}`, { headers: { Authorization: 'Bearer kh2' } })).status).toBe(403);
  await guest.close();
});
