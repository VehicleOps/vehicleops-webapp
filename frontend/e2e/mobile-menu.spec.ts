import { expect, test } from '@playwright/test';
import { customerLogin, resetDemo, URLS } from './helpers';

test.use({ viewport: { width: 375, height: 812 } });
test.beforeEach(resetDemo);

test('điện thoại: menu trượt rộng 300 px, Tab bị giữ trong menu, Esc đóng và trả tiêu điểm', async ({ page }) => {
  await customerLogin(page, 'kh1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.customer}/`);
  const open = page.getByRole('button', { name: 'Mở menu' });
  await open.click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  expect((await menu.boundingBox())!.width).toBe(300);
  for (const name of ['Tìm xe', 'Đơn của tôi', 'Thông báo', 'Tài khoản']) await expect(menu.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();

  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await menu.evaluate((el) => el.contains(document.activeElement)), `Tab lần ${i + 1}`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('điện thoại: chọn mục trong menu thì chuyển trang và đóng menu', async ({ page }) => {
  await customerLogin(page, 'kh1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.customer}/`);
  await page.getByRole('button', { name: 'Mở menu' }).click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: /^Đơn của tôi/ }).click();
  await expect(page).toHaveURL(/\/don$/);
  await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
});

test('máy tính: menu trượt không xuất hiện, thanh điều hướng ngang hiển thị', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${URLS.customer}/`);
  await expect(page.getByRole('button', { name: 'Mở menu' })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
});
