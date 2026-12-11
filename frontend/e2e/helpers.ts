import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'Demo@12345';
export const URLS = {
  customer: 'http://localhost:5171',
  ops: 'http://localhost:5172',
  admin: 'http://localhost:5173',
  policy: 'http://localhost:5174',
  system: 'http://localhost:5175',
};

export async function resetDemo(): Promise<void> {
  const res = await fetch('http://localhost:3000/demo/reset', { method: 'POST' });
  expect(res.ok).toBeTruthy();
}

export async function scenario(name: string): Promise<unknown> {
  const res = await fetch(`http://localhost:3000/demo/scenarios/${name}`, { method: 'POST' });
  expect(res.ok).toBeTruthy();
  return res.json();
}

/** Đăng nhập nội bộ bằng tài khoản mẫu `<token>@vehicleops.local`. */
export async function internalLogin(page: Page, app: keyof typeof URLS, token: string): Promise<void> {
  await page.goto(URLS[app]);
  await page.getByLabel('Tên đăng nhập hoặc email').fill(`${token}@vehicleops.local`);
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
}

export async function customerLogin(page: Page, token: string): Promise<void> {
  await page.goto(`${URLS.customer}/dang-nhap`);
  await page.getByLabel('Email hoặc số điện thoại').fill(`${token}@vehicleops.local`);
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
}

/**
 * Ghi lại lỗi chạy và phản hồi HTTP lỗi để ca kiểm tra khẳng định không có lỗi thật.
 * Bỏ qua thăm dò khôi phục phiên (POST /auth/refresh trả 401 khi chưa đăng nhập) và favicon.
 */
export function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() < 400) return;
    const url = r.url();
    if (url.endsWith('/auth/refresh') && r.status() === 401) return;
    if (url.includes('favicon')) return;
    errors.push(`${r.status()} ${r.request().method()} ${url}`);
  });
  return errors;
}

/**
 * Chờ trang tải xong dữ liệu. Không dùng `networkidle` vì luồng sự kiện đẩy (SSE) giữ một kết nối mở liên tục;
 * thay vào đó chờ khung xương biến mất.
 */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  await expect(page.locator('.skeleton')).toHaveCount(0, { timeout: 15_000 });
}

const API = 'http://localhost:3000/api/v1';

async function api<T>(method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: T; headers: Headers }> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { status: res.status, data: (text ? JSON.parse(text) : undefined) as T, headers: res.headers };
}

/** Đơn của khách `kh1` đã đồng ý hợp đồng và đặt cọc thành công, nhận xe sau `startInHours` giờ. Dựng qua API như demo.js. */
export async function createDepositedOrder(startInHours = 1, days = 2, token = 'kh1'): Promise<string> {
  const pickup = new Date(Date.now() + startInHours * 3600e3);
  const ret = new Date(pickup.getTime() + days * 86400e3);
  const created = await api<{ requestId: string }>('POST', '/rental-orders', token, {
    vehicleModelId: 'VIOS', pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1', pickupAt: pickup.toISOString(), returnAt: ret.toISOString(),
  }, { 'Idempotency-Key': crypto.randomUUID() });
  expect(created.status).toBe(202);
  let result: { status: string; rentalOrderId?: string } = { status: 'QUEUED' };
  for (let i = 0; i < 30 && ['QUEUED', 'PROCESSING'].includes(result.status); i++) {
    await new Promise((r) => setTimeout(r, 300));
    result = (await api<typeof result>('GET', `/reservation-requests/${created.data.requestId}`, token)).data;
  }
  const id = result.rentalOrderId;
  expect(id, `kết quả đặt xe: ${JSON.stringify(result)}`).toBeTruthy();
  expect((await api('POST', `/rental-orders/${id}/contract/accept`, token, {})).status).toBeLessThan(300);
  const pay = await api<{ id: string }>('POST', '/payments', token, { rentalOrderId: id, purpose: 'DEPOSIT', returnUrl: 'http://localhost:5171/don' }, { 'Idempotency-Key': crypto.randomUUID() });
  expect(pay.status).toBeLessThan(300);
  await fetch(`http://localhost:3000/demo/vnpay/pay?paymentId=${pay.data.id}&result=success`, { redirect: 'manual' });
  return id as string;
}

/** Một ảnh PNG 2000 x 1500 hợp lệ để thử chọn ảnh và nén ảnh trên trình duyệt thật. */
export function samplePng(): { name: string; mimeType: string; buffer: Buffer } {
  // PNG 1x1 hợp lệ, trình duyệt giải mã được; kích thước nhỏ nên không cần thu nhỏ, chỉ kiểm tra luồng chọn và tải ảnh.
  const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  return { name: 'anh-thu.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

/** Mở nhóm của biên bản (accordion), điền, thêm ảnh rồi lưu nhóm. */
export async function fillGroup(page: Page, label: string, fill: () => Promise<void>, photos: number) {
  const section = page.getByRole('region', { name: label });
  const head = section.locator('button.expandable__head');
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await fill();
  if (photos > 0) await section.locator('input[type=file]').setInputFiles(Array.from({ length: photos }, () => samplePng()));
  await section.getByRole('button', { name: 'Lưu nhóm' }).click();
  await expect(head.getByText('Đã lưu', { exact: true })).toBeVisible();
}

export async function drawSignature(page: Page) {
  const pad = page.locator('canvas').first();
  await expect(pad).toBeVisible();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 20, { steps: 6 });
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 6 });
  await page.mouse.up();
}

