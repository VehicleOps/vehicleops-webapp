import { expect, test, type Page } from '@playwright/test';
import { customerLogin, internalLogin, resetDemo, scenario, URLS } from './helpers';

test.beforeEach(resetDemo);

/** Vòng Tab trong phần tử `dialog` đang mở: tiêu điểm không được ra khỏi hộp thoại. */
async function expectFocusStaysIn(page: Page, dialog: ReturnType<Page['getByRole']>, presses: number, shift = false) {
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press(shift ? 'Shift+Tab' : 'Tab');
    const inside = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(inside, `lần nhấn ${i + 1} (${shift ? 'Shift+Tab' : 'Tab'}) làm tiêu điểm ra khỏi hộp thoại`).toBe(true);
  }
}

test('đăng nhập hoàn toàn bằng bàn phím, Tab theo thứ tự trên màn hình và có viền tiêu điểm', async ({ page }) => {
  await page.goto(`${URLS.admin}/dang-nhap`);
  const user = page.getByLabel('Tên đăng nhập hoặc email');
  await user.focus();
  await page.keyboard.type('rom1@vehicleops.local');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('textbox', { name: 'Mật khẩu' })).toBeFocused();
  await page.keyboard.type('Demo@12345');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Hiện mật khẩu' })).toBeFocused();
  const outline = await page.getByRole('button', { name: 'Hiện mật khẩu' }).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline, 'nút đang có tiêu điểm phải có viền nhìn thấy').not.toBe('none');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Hộp thư quyết định' })).toBeVisible();
});

test('hộp thoại xác nhận: tiêu điểm vào hộp thoại, Tab và Shift+Tab không thoát ra ngoài, Esc đóng và trả tiêu điểm', async ({ page }) => {
  await internalLogin(page, 'system', 'it1');
  await page.getByRole('button', { name: 'Khóa' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await expectFocusStaysIn(page, dialog, 8);
  await expectFocusStaysIn(page, dialog, 8, true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BUTTON');
});

test('ngăn kéo: tiêu điểm bị giữ trong ngăn kéo, Esc đóng và trả tiêu điểm về nút mở', async ({ page }) => {
  await internalLogin(page, 'system', 'it1');
  const open = page.getByRole('button', { name: 'Tạo tài khoản' });
  await open.click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expectFocusStaysIn(page, drawer, 14);
  await expectFocusStaysIn(page, drawer, 14, true);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('khách: menu thông báo và liên kết điều hướng dùng được bằng bàn phím', async ({ page }) => {
  await customerLogin(page, 'kh1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.customer}/thong-bao`);
  await page.getByRole('link', { name: 'Đơn của tôi' }).first().focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/don$/);
});

test('Hỏi đáp mở và đóng bằng phím Enter', async ({ page }) => {
  await page.goto(URLS.customer);
  const question = page.getByText('Tôi có thể hủy đơn không?');
  await question.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('details.faq[open]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('details.faq[open]')).toHaveCount(0);
});

test('Hộp thư quyết định: mục chọn được bằng Enter và duyệt đơn không cần chuột', async ({ page }) => {
  await scenario('pending-approval');
  await internalLogin(page, 'admin', 'rom1');
  const row = page.locator('a.inbox__row').first();
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Duyệt đơn' })).toBeVisible();
});
