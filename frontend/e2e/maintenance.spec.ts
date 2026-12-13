import { expect, test } from '@playwright/test';
import { internalLogin, resetDemo, scenario, URLS } from './helpers';

const api = 'http://localhost:3000/api/v1';
const orders = api + '/maintenance-orders';
const rom = { Authorization: 'Bearer rom1' };
const ops = { Authorization: 'Bearer nvvh-q1' };
const date = (days: number) => new Date(Date.now() + (24 * days + 7) * 3600e3).toISOString().slice(0, 10);

test.beforeEach(async () => { await resetDemo(); });

test('QT-08 hẹn ngày tạo lệnh, giữ xe sẵn sàng và ngăn lập trùng', async ({ page, request }) => {
  await internalLogin(page, 'admin', 'rom1');
  await page.waitForURL((url) => !url.pathname.includes('dang-nhap'));
  await page.goto(URLS.admin + '/hop-thu/MAINTENANCE_FLAG~XE-02');
  await page.getByLabel('Quyết định', { exact: true }).selectOption('LATER');
  const scheduledStartAt = date(7);
  await page.getByLabel(/^Ngày bảo dưỡng/).fill(scheduledStartAt);
  await page.getByLabel(/^Lý do/).fill('Thay nhớt định kỳ');
  const created = page.waitForResponse((r) => r.url().endsWith('/maintenance-orders') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Lưu quyết định' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({
    vehicleId: 'XE-02', vehicleStatus: 'AVAILABLE', status: 'OPEN',
    scheduledStartAt: new Date(scheduledStartAt + 'T00:00:00+07:00').toISOString(),
  });
  await expect(page.getByText(/Đã hẹn bảo dưỡng ngày/)).toBeVisible();
  const duplicate = await request.post(orders, { headers: rom, data: { vehicleId: 'XE-02', reason: 'Kiểm tra lại' } });
  expect(duplicate.status()).toBe(409);
  expect(await duplicate.json()).toMatchObject({ code: 'MAINTENANCE_ALREADY_OPEN' });
  await request.post('http://localhost:3000/demo/clock/advance?minutes=10080');
  const vehicle = await request.get(api + '/vehicles/XE-02', { headers: rom });
  expect(await vehicle.json()).toMatchObject({ status: 'MAINTENANCE', maintenanceDue: false });
});

test('trả lỗi đúng trường khi quá hạn hẹn hoặc trùng chuyến thuê', async ({ request }) => {
  await scenario('in-progress');
  for (const [days, status, code] of [[31, 400, 'INVALID_VALUE'], [1, 409, 'SCHEDULE_CONFLICT']] as const) {
    const res = await request.post(orders, { headers: rom, data: { vehicleId: 'XE-01', reason: 'Thay nhớt', scheduledStartAt: date(days) } });
    expect(res.status()).toBe(status);
    expect(await res.json()).toMatchObject({ errors: [{ field: 'scheduledStartAt', code }] });
  }
});

test('TN-18 từ chối thiếu liên hệ hoặc số km và cho gửi lại đúng phiên bản', async ({ request }) => {
  const created = await request.post(orders, { headers: rom, data: { vehicleId: 'XE-01', reason: 'Thay nhớt', assigneeId: 'NVVH-Q1' } });
  expect(created.status()).toBe(201);
  const { id } = await created.json() as { id: string };
  const url = orders + '/' + id;
  const garage = { garageName: 'Garage An Phú', handoverPhotoFileIds: ['F-1'] };
  const headers = { ...ops, 'If-Match': created.headers().etag! };
  const missing = await request.post(url + '/send-to-garage', { headers, data: { ...garage, garageContact: '  ' } });
  expect(missing.status()).toBe(400);
  expect(await missing.json()).toMatchObject({ errors: [{ field: 'garageContact', code: 'REQUIRED' }] });
  const sent = await request.post(url + '/send-to-garage', { headers, data: { ...garage, garageContact: ' 0900000123 ' } });
  expect(await sent.json()).toMatchObject({ status: 'AT_GARAGE', garageContact: '0900000123' });
  headers['If-Match'] = sent.headers().etag!;
  const result = { result: 'Đã thay nhớt', receiptPhotoFileIds: ['F-2'] };
  for (const [odo, code] of [[undefined, 'REQUIRED'], [12399, 'LESS_THAN_PREVIOUS']] as const) {
    const res = await request.post(url + '/complete', { headers, data: { ...result, odo } });
    expect(res.status()).toBe(400);
    expect(await res.json()).toMatchObject({ errors: [{ field: 'odo', code }] });
  }
  const done = await request.post(url + '/complete', { headers, data: { ...result, odo: 12401 } });
  expect(await done.json()).toMatchObject({ maintenanceOrder: { status: 'COMPLETED', odo: 12401 } });
});

test('hủy lịch hẹn cho phép lập lại cùng ngày và bắt đầu sớm', async ({ request }) => {
  const data = { vehicleId: 'XE-01', scheduledStartAt: date(30), reason: 'Thay nhớt', assigneeId: 'NVVH-Q1' };
  const first = await request.post(orders, { headers: rom, data });
  expect(first.status()).toBe(201);
  const { id } = await first.json() as { id: string };
  const cancelled = await request.post(orders + '/' + id + '/cancel', {
    headers: { ...rom, 'If-Match': first.headers().etag! }, data: { reason: 'Lập nhầm' },
  });
  expect(await cancelled.json()).toMatchObject({ maintenanceOrder: { status: 'CANCELLED' }, vehicle: { status: 'AVAILABLE' } });
  const second = await request.post(orders, { headers: rom, data });
  expect(second.status()).toBe(201);
  const next = await second.json() as { id: string; scheduledStartAt: string };
  const started = await request.post(orders + '/' + next.id + '/start', { headers: { ...ops, 'If-Match': second.headers().etag! }, data: {} });
  const active = await started.json() as { status: string; scheduledStartAt: string };
  expect(active.status).toBe('IN_PROGRESS');
  expect(Date.parse(active.scheduledStartAt)).toBeLessThan(Date.parse(next.scheduledStartAt));
});

test('lệnh liên tiếp chỉ được bắt đầu sau quyết định tiếp tục sửa', async ({ request }) => {
  const { maintenanceOrderId } = await scenario('maintenance-flag') as { maintenanceOrderId: string };
  const url = orders + '/' + maintenanceOrderId;
  const order = await request.get(url, { headers: rom });
  const assigned = await request.post(url + '/assign', { headers: { ...rom, 'If-Match': order.headers().etag! }, data: { assigneeId: 'NVVH-Q1' } });
  const blocked = await request.post(url + '/start', { headers: { ...ops, 'If-Match': assigned.headers().etag! }, data: {} });
  expect(blocked.status()).toBe(422);
  expect(await blocked.json()).toMatchObject({ errors: [{ code: 'CONSECUTIVE_DECISION_REQUIRED', target: 'maintenanceOrder' }] });
  const allowed = await request.post(url + '/decision', {
    headers: { ...rom, 'If-Match': assigned.headers().etag! }, data: { decision: 'CONTINUE', reason: 'Đã kiểm tra xe' },
  });
  const started = await request.post(url + '/start', { headers: { ...ops, 'If-Match': allowed.headers().etag! }, data: {} });
  expect(await started.json()).toMatchObject({ status: 'IN_PROGRESS' });
});
