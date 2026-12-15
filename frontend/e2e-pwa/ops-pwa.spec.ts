import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, resetDemo, samplePng, scenario } from '../e2e/helpers';

test.beforeEach(resetDemo);

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('Tên đăng nhập hoặc email').fill('nvvh-q1@vehicleops.local');
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
}

/** Lần tải đầu chưa được service worker điều khiển; chờ cài xong rồi tải lại để các yêu cầu sau đi qua nó. */
async function controlled(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

test('manifest và biểu tượng hợp lệ, service worker đã cài và điều khiển trang', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json() as { name: string; display: string; start_url: string; icons: { src: string; sizes: string }[] };
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/ca');
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200);
  await login(page);
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(false); // lần tải đầu
  await controlled(page);
});

test('mất mạng khi đang làm việc: huy hiệu Ngoại tuyến và dữ liệu lưu gần nhất kèm giờ', async ({ page, context }) => {
  await scenario('in-progress');
  await login(page);
  await controlled(page);
  await page.getByRole('link', { name: 'Việc hôm nay' }).first().click();
  await expect(page.getByText('DT-001').first()).toBeVisible();
  await page.getByRole('link', { name: 'Sự cố' }).first().click();
  await page.getByRole('link', { name: 'Việc hôm nay' }).first().click();
  await expect(page.getByText('DT-001').first()).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByText('Ngoại tuyến').first()).toBeVisible();
  await page.getByRole('link', { name: 'Sự cố' }).first().click();
  await page.getByRole('link', { name: 'Việc hôm nay' }).first().click();
  await expect(page.getByText(/Đang ngoại tuyến\. Dữ liệu lúc \d{2}:\d{2}\./)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('DT-001').first()).toBeVisible();
  await context.setOffline(false);
});

test('ghi nhận sự cố khi mất mạng được xếp hàng rồi tự đồng bộ khi có mạng, không tạo bản trùng', async ({ page, context }) => {
  await scenario('in-progress');
  await login(page);
  await controlled(page);
  await page.getByRole('link', { name: 'Sự cố' }).first().click();
  await page.getByRole('link', { name: /Ghi nhận sự cố/ }).first().click();
  await expect(page.getByLabel(/^Mã xe/)).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByText('Ngoại tuyến').first()).toBeVisible();
  await page.getByLabel(/^Mã xe/).fill('XE-01');
  await page.getByLabel(/^Mã đơn thuê/).fill('DT-001');
  await page.getByLabel(/^Loại sự cố/).selectOption({ index: 1 });
  await page.getByLabel(/^Mô tả/).fill('Ghi nhận khi mất mạng: trầy cản trước.');
  await page.locator('input[type=file]').setInputFiles(samplePng());
  await page.getByRole('button', { name: 'Lưu, gửi khi có mạng' }).click();
  await expect(page.getByText('Đã lưu sự cố trên máy, chờ đồng bộ.')).toBeVisible({ timeout: 15_000 });

  const listBefore = await (await fetch('http://localhost:3000/api/v1/incidents', { headers: { Authorization: 'Bearer nvvh-q1' } })).json() as { items: { description: string }[] };
  expect(listBefore.items.some((i) => i.description.includes('Ghi nhận khi mất mạng'))).toBe(false);

  await context.setOffline(false);
  await expect(page.getByText('Đã đồng bộ').first()).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('Đã lưu sự cố trên máy, chờ đồng bộ.')).toHaveCount(0);
  await expect(page.getByText('Kiểm tra kết quả trong danh sách sự cố.')).toBeVisible();
  await expect(page.getByText('1 ảnh bằng chứng')).toBeVisible();
  const listAfter = await (await fetch('http://localhost:3000/api/v1/incidents', { headers: { Authorization: 'Bearer nvvh-q1' } })).json() as { items: { description: string }[] };
  expect(listAfter.items.filter((i) => i.description.includes('Ghi nhận khi mất mạng'))).toHaveLength(1);
});

test('đăng xuất xóa dữ liệu đã lưu của người dùng khỏi bộ nhớ đệm', async ({ page }) => {
  await scenario('in-progress');
  await login(page);
  await controlled(page);
  await page.getByRole('link', { name: 'Việc hôm nay' }).first().click();
  await expect(page.getByText('DT-001').first()).toBeVisible();
  expect(await page.evaluate(async () => (await caches.keys()).includes('ops-api'))).toBe(true);
  await page.getByRole('button', { name: 'Đăng xuất' }).first().click();
  await page.waitForURL(/dang-nhap/);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes('ops-api'))).toBe(false);
});

test('mở lại ứng dụng khi mất mạng: về trang đăng nhập, báo số thao tác chưa đồng bộ, hàng đợi vẫn còn', async ({ page, context }) => {
  await scenario('in-progress');
  await login(page);
  await controlled(page);
  await page.getByRole('link', { name: 'Sự cố' }).first().click();
  await page.getByRole('link', { name: /Ghi nhận sự cố/ }).first().click();
  await expect(page.getByLabel(/^Mã xe/)).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText('Ngoại tuyến').first()).toBeVisible();
  await page.getByLabel(/^Mã xe/).fill('XE-01');
  await page.getByLabel(/^Loại sự cố/).selectOption({ index: 1 });
  await page.getByLabel(/^Mô tả/).fill('Còn trong hàng đợi khi mở lại.');
  await page.getByRole('button', { name: 'Lưu, gửi khi có mạng' }).click();
  await expect(page.getByText('Đã lưu sự cố trên máy, chờ đồng bộ.')).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await page.waitForURL(/dang-nhap/);
  await expect(page.getByText(/Có 1 thao tác chưa đồng bộ/)).toBeVisible();
  await context.setOffline(false);
});
