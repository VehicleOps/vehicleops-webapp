import { expect, test } from '@playwright/test';
import { internalLogin, resetDemo, URLS } from './helpers';

test.beforeEach(resetDemo);

test('khách chưa đăng nhập đọc được toàn văn điều khoản ở trang đăng ký; bản nháp vẫn không công khai', async ({ page }) => {
  await page.goto(`${URLS.customer}/dang-ky`);
  await page.getByText(/Đọc điều khoản và chính sách dữ liệu/).click();
  const text = page.getByRole('region', { name: 'Nội dung điều khoản' });
  await expect(text).toBeVisible();
  expect((await text.innerText()).trim().length).toBeGreaterThan(20);
  // Không đăng nhập thì không soạn được.
  const write = await fetch('http://localhost:3000/api/v1/terms-versions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  expect(write.status).toBe(401);
});

test('đơn tạo hộ vượt ngưỡng rủi ro thì chờ duyệt và vào Hộp thư quyết định', async ({ page }) => {
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.getByRole('link', { name: 'Tạo đơn' }).first().click();
  await page.getByLabel(/Số điện thoại khách/).fill('0900000002');
  await page.getByRole('button', { name: 'Tìm khách' }).click();
  await expect(page.getByText(/45% \(ngưỡng duyệt 30%\)/)).toBeVisible();
  await page.getByRole('button', { name: 'Chọn khách' }).click();
  const at = (days: number) => new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10);
  await page.getByLabel('Nhận xe').fill(`${at(3)}T09:00`);
  await page.getByLabel('Trả xe').fill(`${at(5)}T09:00`);
  await page.getByRole('list', { name: 'Mẫu xe còn trống' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(page.getByText(/đơn sẽ chờ quản lý duyệt/)).toBeVisible();
  await page.getByRole('button', { name: 'Tạo đơn' }).click();
  const result = page.getByRole('region', { name: 'Kết quả tạo đơn' });
  await expect(result.getByText('Chờ duyệt')).toBeVisible();
  const orderId = (await result.getByRole('heading').innerText()).replace('Đơn ', '');
  const inbox = await (await fetch('http://localhost:3000/api/v1/decision-inbox', { headers: { Authorization: 'Bearer rom1' } })).text();
  expect(inbox).toContain(orderId);
  await page.getByRole('link', { name: 'Về Việc hôm nay' }).click();
  await expect(page).toHaveURL(/viec-hom-nay/);
});

test('phiên bản đã bị thay thế: khách đã đăng nhập vẫn đọc được, khách vãng lai thì không', async () => {
  const api = 'http://localhost:3000/api/v1';
  const gd = { Authorization: 'Bearer gd1', 'content-type': 'application/json' };
  const old = await (await fetch(`${api}/terms-versions/current`)).json() as { id: string };
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const draft = await fetch(`${api}/terms-versions`, { method: 'POST', headers: gd, body: JSON.stringify({ kind: 'RENTAL_TERMS', content: 'Điều khoản mới dùng cho ca kiểm tra phiên bản cũ.', effectiveFrom: today }) });
  expect(draft.status).toBe(201);
  const { id } = await draft.json() as { id: string };
  expect((await fetch(`${api}/terms-versions/${id}`)).status).toBe(404); // bản nháp
  const publish = await fetch(`${api}/terms-versions/${id}/publish`, { method: 'POST', headers: { ...gd, 'If-Match': draft.headers.get('etag')! }, body: '{}' });
  expect(publish.status).toBe(200);

  expect((await fetch(`${api}/terms-versions/${old.id}`)).status).toBe(404);
  expect((await fetch(`${api}/terms-versions/${old.id}`, { headers: { Authorization: 'Bearer kh1' } })).status).toBe(200);
  const anonymous = await (await fetch(`${api}/terms-versions`)).json() as { id: string }[];
  expect(anonymous.map((t) => t.id)).toEqual([id]);
});
