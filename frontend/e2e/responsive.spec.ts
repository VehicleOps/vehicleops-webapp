import { expect, test, type Page } from '@playwright/test';
import { customerLogin, internalLogin, resetDemo, settle, URLS } from './helpers';

test.use({ viewport: { width: 375, height: 812 } });
test.beforeEach(resetDemo);

async function noHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'trang tràn ngang so với khung điện thoại').toBeLessThanOrEqual(0);
}

const customerPaths = ['/', '/tim-xe', '/don', '/thong-bao', '/tai-khoan'];
for (const path of customerPaths) {
  test(`khách ${path} không tràn ngang ở 375 px`, async ({ page }) => {
    await customerLogin(page, 'kh1');
    await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
    await page.goto(`${URLS.customer}${path}`);
    await settle(page);
    await noHorizontalOverflow(page);
  });
}

const internal: Array<[keyof typeof URLS, string, string[]]> = [
  ['ops', 'nvvh-q1', ['/ca', '/viec-hom-nay', '/su-co', '/tao-don']],
  ['admin', 'rom1', ['/hop-thu', '/don', '/don/tien-coc', '/ca', '/doi-xe/phuong-tien', '/doi-xe/lich', '/su-co/danh-sach', '/bao-cao/van-hanh']],
  ['policy', 'gd1', ['/tham-so', '/dieu-khoan', '/lich-su', '/bao-cao/van-hanh']],
  ['system', 'it1', ['/tai-khoan', '/chi-nhanh', '/dich-vu/vnpay', '/nhat-ky']],
];
for (const [app, token, paths] of internal) {
  for (const path of paths) {
    test(`${app} ${path} không tràn ngang ở 375 px`, async ({ page }) => {
      await internalLogin(page, app, token);
      await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
      await page.goto(`${URLS[app]}${path}`);
      await settle(page);
      await noHorizontalOverflow(page);
    });
  }
}
