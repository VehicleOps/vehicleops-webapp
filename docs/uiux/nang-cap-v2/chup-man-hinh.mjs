// Chụp các màn chính ở 1440 px và 375 px để so trước và sau.
// Chạy từ thư mục frontend, khi demo đang bật (.\chay-demo.ps1 -NoBrowser):
//   node ../docs/uiux/nang-cap-v2/chup-man-hinh.mjs truoc
//   node ../docs/uiux/nang-cap-v2/chup-man-hinh.mjs sau
// Ảnh nằm ở frontend/test-results/anh-<nhãn>/ (đã được .gitignore bỏ qua; Playwright xóa thư mục này mỗi lần chạy e2e).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(join(process.cwd(), 'package.json'));
const { chromium } = require('@playwright/test');
const label = process.argv[2] ?? 'sau';
const out = join(process.cwd(), 'test-results', `anh-${label}`);
mkdirSync(out, { recursive: true });

const PORT = { customer: 5171, ops: 5172, admin: 5173, policy: 5174, system: 5175 };
const at = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T09:00`;
};
const q = `branch=CN-Q1&from=${at(3)}&to=${at(5)}`;
const SCREENS = [
  ['customer', null, ['/', '/dang-nhap', '/dang-ky', `/tim-xe?${q}`, `/mau-xe/VIOS?${q}`]],
  ['customer', 'kh1', ['/don', '/thong-bao', '/tai-khoan']],
  ['customer', 'kh2', ['/don']],
  ['ops', null, ['/dang-nhap']],
  ['ops', 'nvvh-q1', ['/viec-hom-nay', '/ca', '/tao-don', '/su-co']],
  ['admin', 'rom1', ['/hop-thu', '/don', '/ca', '/doi-xe/phuong-tien', '/doi-xe/lich', '/su-co/danh-sach', '/bao-cao/van-hanh']],
  ['policy', 'gd1', ['/tham-so', '/dieu-khoan']],
  ['system', 'it1', ['/tai-khoan', '/dich-vu/vnpay', '/nhat-ky']],
];

await fetch('http://localhost:3000/demo/reset', { method: 'POST' });
await fetch('http://localhost:3000/demo/scenarios/pending-approval', { method: 'POST' });
const browser = await chromium.launch({ channel: 'chrome' });
for (const [size, viewport] of [['1440', { width: 1440, height: 900 }], ['375', { width: 375, height: 812 }]]) {
  for (const [app, user, paths] of SCREENS) {
    const ctx = await browser.newContext({ viewport, locale: 'vi-VN' });
    const page = await ctx.newPage();
    const base = `http://localhost:${PORT[app]}`;
    if (user) {
      await page.goto(`${base}/dang-nhap`);
      await page.getByLabel(app === 'customer' ? 'Email hoặc số điện thoại' : 'Tên đăng nhập hoặc email').fill(`${user}@vehicleops.local`);
      await page.getByRole('textbox', { name: 'Mật khẩu' }).fill('Demo@12345');
      await page.getByRole('button', { name: 'Đăng nhập' }).click();
      await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
    }
    for (const path of paths) {
      await page.goto(base + path);
      await page.locator('.skeleton-list').first().waitFor({ state: 'detached', timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(600);
      const name = `${size}-${app}${user ? `-${user}` : ''}${path.split('?')[0].replaceAll('/', '_')}.png`;
      await page.screenshot({ path: join(out, name), fullPage: path === '/' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      console.log(name, overflow > 0 ? `TRÀN NGANG ${overflow}px` : '');
    }
    await ctx.close();
  }
}
await browser.close();
