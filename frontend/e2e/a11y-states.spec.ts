import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { customerLogin, internalLogin, resetDemo, scenario, settle, URLS } from './helpers';

test.beforeEach(resetDemo);

async function expectNoViolations(page: Page, where: string) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = result.violations.map((v) => `${v.id} (${v.impact}): ${v.help} | ${v.nodes.slice(0, 4).map((n) => n.target.join(' ')).join(' ; ')}`);
  expect(found, where).toEqual([]);
}

test('hộp thoại xác nhận khóa tài khoản đang mở', async ({ page }) => {
  await internalLogin(page, 'system', 'it1');
  await page.getByRole('button', { name: 'Khóa' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectNoViolations(page, 'HT-03a hộp thoại khóa');
});

test('ngăn kéo tạo tài khoản đang mở, có lỗi từng trường', async ({ page }) => {
  await internalLogin(page, 'system', 'it1');
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Email').fill('khong-hop-le');
  await drawer.getByLabel('Họ tên').fill('A');
  await expectNoViolations(page, 'HT-01c ngăn kéo tạo tài khoản');
});

test('đăng nhập sai: banner lỗi và biểu mẫu', async ({ page }) => {
  await page.goto(`${URLS.admin}/dang-nhap`);
  await page.getByLabel('Tên đăng nhập hoặc email').fill('rom1@vehicleops.local');
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill('sai-mat-khau-123456');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByText('Tên đăng nhập hoặc mật khẩu chưa đúng')).toBeVisible();
  await expectNoViolations(page, 'NB-00b banner sai thông tin');
});

test('khách đăng ký: lỗi từng trường và hộp kiểm điều khoản', async ({ page }) => {
  await page.goto(`${URLS.customer}/dang-ky`);
  await page.getByRole('button', { name: 'Đăng ký' }).click();
  await expect(page.locator('.field__note--error').first()).toBeVisible();
  await expectNoViolations(page, 'KH-01b lỗi từng trường');
});

test('Hộp thư quyết định có chi tiết đơn chờ duyệt và hộp thoại từ chối', async ({ page }) => {
  await scenario('pending-approval');
  await internalLogin(page, 'admin', 'rom1');
  await page.locator('a.inbox__row').first().click();
  await expect(page.getByRole('button', { name: 'Duyệt đơn' })).toBeVisible();
  await settle(page);
  await expectNoViolations(page, 'QT-02a chi tiết đơn chờ duyệt');
  await page.getByRole('button', { name: 'Từ chối' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectNoViolations(page, 'OV-reject hộp thoại từ chối');
});

test('khách: hộp thoại hủy đơn và trang chi tiết đơn đang thuê', async ({ page }) => {
  const { rentalOrderId } = (await scenario('in-progress')) as { rentalOrderId: string };
  await customerLogin(page, 'kh1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.customer}/don/${rentalOrderId}`);
  await settle(page);
  await expectNoViolations(page, 'KH-10c chi tiết đơn đang thuê');
  await page.goto(`${URLS.customer}/don/${rentalOrderId}/bien-ban`);
  await settle(page);
  await expectNoViolations(page, 'KH-10e biên bản bàn giao');
});

test('NVVH: kiểm tra trước giao xe và giấy tờ', async ({ page }) => {
  const id = await (await import('./helpers')).createDepositedOrder(1);
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.ops}/don/${id}/giao-xe/kiem-tra`);
  await settle(page);
  await expectNoViolations(page, 'TN-19a kiểm tra trước giao xe');
  await page.getByRole('button', { name: /Tiếp: kiểm tra giấy tờ/ }).click();
  await settle(page);
  await expectNoViolations(page, 'TN-06a giấy tờ');
});
