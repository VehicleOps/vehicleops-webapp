import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { customerLogin, internalLogin, resetDemo, scenario, settle, URLS } from './helpers';

test.beforeEach(resetDemo);

/** Quét WCAG 2.0/2.1 A và AA (gồm độ tương phản) và trả mô tả từng vi phạm để đọc được trong kết quả test. */
async function violations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return result.violations.map((v) => `${v.id} (${v.impact}): ${v.help} | ${v.nodes.slice(0, 4).map((n) => n.target.join(' ')).join(' ; ')}${v.nodes.length > 4 ? ` +${v.nodes.length - 4}` : ''}`);
}

async function scan(page: Page, base: string, path: string) {
  await page.goto(`${base}${path}`);
  await settle(page);
  expect(await violations(page), `${base}${path}`).toEqual([]);
}

const QUERY = (() => {
  const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(9, 0, 0, 0);
  const e = new Date(d); e.setDate(e.getDate() + 1);
  const f = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}T09:00`;
  return `branch=CN-Q1&from=${f(d)}&to=${f(e)}`;
})();

test.describe('khách hàng', () => {
  for (const path of ['/', '/dang-nhap', '/dang-ky', '/quen-mat-khau', `/tim-xe?${QUERY}`]) {
    test(`công khai ${path}`, async ({ page }) => scan(page, URLS.customer, path));
  }
  for (const path of ['/don', '/thong-bao', '/tai-khoan', '/tai-khoan/sua', '/tai-khoan/mat-khau', '/tai-khoan/dong-y']) {
    test(`đã đăng nhập ${path}`, async ({ page }) => {
      await customerLogin(page, 'kh1');
      await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
      await scan(page, URLS.customer, path);
    });
  }
});

const internal: Array<[keyof typeof URLS, string, string[]]> = [
  ['ops', 'nvvh-q1', ['/ca', '/viec-hom-nay', '/tao-don', '/su-co', '/su-co/moi']],
  ['admin', 'rom1', ['/hop-thu', '/don', '/don/tien-coc', '/ca', '/doi-xe/phuong-tien', '/doi-xe/mau-xe', '/doi-xe/bang-gia', '/doi-xe/bao-duong', '/doi-xe/lich', '/su-co/danh-sach', '/su-co/vi-pham', '/bao-cao/van-hanh', '/bao-cao/danh-gia']],
  ['policy', 'gd1', ['/tham-so', '/tham-so-ai', '/dieu-khoan', '/lich-su', '/bao-cao/van-hanh']],
  ['system', 'it1', ['/tai-khoan', '/chi-nhanh', '/dich-vu/vnpay', '/dich-vu/email', '/nhat-ky']],
];
for (const [app, token, paths] of internal) {
  test(`${app}: trang đăng nhập nội bộ`, async ({ page }) => scan(page, URLS[app], '/dang-nhap'));
  for (const path of paths) {
    test(`${app} ${path}`, async ({ page }) => {
      await scenario('pending-approval');
      await internalLogin(page, app, token);
      await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
      await scan(page, URLS[app], path);
    });
  }
}
