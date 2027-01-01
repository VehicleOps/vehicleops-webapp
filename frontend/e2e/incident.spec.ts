import { expect, test } from '@playwright/test';
import { collectConsoleErrors, customerLogin, internalLogin, resetDemo, scenario, URLS } from './helpers';

test.beforeEach(resetDemo);

test('sự cố: ROM phê duyệt, khách khiếu nại, ROM giải quyết, khách thấy kết quả', async ({ browser }) => {
  const { incidentId } = (await scenario('incident-proposal')) as { incidentId: string };
  const rom = await (await browser.newContext()).newPage();
  const customer = await (await browser.newContext()).newPage();
  const errors = [...collectConsoleErrors(rom), ...collectConsoleErrors(customer)];

  // 1. ROM xét duyệt đề xuất (chưa có kết quả nào cho khách).
  await internalLogin(rom, 'admin', 'rom1');
  await rom.locator('a.inbox__row').filter({ hasText: incidentId }).click();
  await expect(rom.getByRole('region', { name: 'Thông báo gửi khách' })).toBeVisible();
  await rom.getByRole('button', { name: 'Phê duyệt' }).click();
  await expect(rom.getByText(/Đã phê duyệt/).first()).toBeVisible({ timeout: 15_000 });

  // 2. Khách xem kết quả và gửi khiếu nại có lý do.
  await customerLogin(customer, 'kh1');
  await customer.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await customer.goto(`${URLS.customer}/su-co/${incidentId}`);
  await customer.getByRole('button', { name: 'Khiếu nại' }).click();
  await customer.getByRole('button', { name: 'Gửi khiếu nại' }).click();
  await expect(customer.getByText(/lý do/i).first()).toBeVisible();
  await customer.getByLabel(/^Lý do khiếu nại/).fill('Xe đã có vết xước này từ trước khi tôi nhận.');
  await customer.getByRole('button', { name: 'Gửi khiếu nại' }).click();
  await expect(customer.getByText('Đã tiếp nhận khiếu nại')).toBeVisible({ timeout: 15_000 });

  // 3. Khiếu nại hiện ở Hộp thư của ROM nhờ luồng sự kiện đẩy, không cần tải lại trang.
  await rom.getByRole('link', { name: '← Hộp thư quyết định' }).click().catch(() => undefined);
  const dispute = rom.locator('a.inbox__row').filter({ hasText: 'Khiếu nại' });
  await expect(dispute).toHaveCount(1, { timeout: 15_000 });
  await dispute.click();
  await rom.getByRole('button', { name: 'Ghi nhận quyết định' }).click();
  await expect(rom.getByText(/đã giải quyết|Đã ghi nhận/i).first()).toBeVisible({ timeout: 15_000 });

  // 4. Khách thấy kết quả khiếu nại.
  await customer.goto(`${URLS.customer}/su-co/${incidentId}`);
  await expect(customer.getByText(/Kết quả khiếu nại/)).toBeVisible({ timeout: 15_000 });
  await expect(customer.getByRole('button', { name: 'Khiếu nại' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('NVVH ghi nhận sự cố rồi xác minh đủ căn cứ', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await scenario('in-progress');
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.ops}/su-co/moi`);
  await page.getByLabel(/^Xe/).selectOption('XE-01');
  await expect(page.getByLabel(/^Đơn thuê liên quan/)).toHaveValue('DT-001');
  await page.getByLabel(/^Loại sự cố/).selectOption({ index: 1 });
  await page.getByLabel(/^Mô tả/).fill('Gương chiếu hậu bên phải bị nứt khi nhận lại.');
  await page.getByRole('button', { name: /Ghi nhận sự cố|Gửi/ }).last().click();
  await expect(page).toHaveURL(/\/su-co\/SC-\d+/, { timeout: 15_000 });
  const verify = page.getByRole('button', { name: 'Đủ căn cứ' });
  await expect(verify).toBeDisabled();
  await page.getByLabel(/^Kết quả xác minh/).fill('Đã kiểm tra tại chi nhánh: gương nứt, đúng như mô tả.');
  await verify.click();
  await expect(page.getByText(/Chờ|đề xuất|quản lý/i).first()).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});
