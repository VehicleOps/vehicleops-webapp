import { expect, test } from '@playwright/test';
import { collectConsoleErrors, internalLogin, resetDemo, URLS } from './helpers';

test.beforeEach(resetDemo);

test('bàn giao ca: NVVH ca trước gửi, ca sau đối chiếu và tiếp nhận; người gửi không tự tiếp nhận', async ({ browser }) => {
  const sender = await (await browser.newContext()).newPage();
  const receiver = await (await browser.newContext()).newPage();
  const errors = [...collectConsoleErrors(sender), ...collectConsoleErrors(receiver)];

  await internalLogin(sender, 'ops', 'nvvh-q1');
  await sender.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await sender.goto(`${URLS.ops}/ca/ban-giao`);
  await sender.getByRole('button', { name: 'Lập bàn giao ca' }).click();
  await expect(sender.getByRole('region', { name: 'Tổng hợp ca' })).toBeVisible();
  await sender.getByLabel(/^Tiền mặt đếm trong két/).fill('0');
  await sender.getByLabel(/^Ghi chú cho ca sau/).fill('Không có việc tồn.');
  await sender.getByRole('button', { name: 'Gửi bàn giao' }).click();
  await expect(sender.getByText(/Đã gửi, chờ ca sau tiếp nhận/)).toBeVisible({ timeout: 15_000 });

  // Người gửi không thấy nút tiếp nhận ca của chính mình.
  await sender.goto(`${URLS.ops}/ca`);
  await expect(sender.getByRole('link', { name: 'Tiếp nhận ca' })).toHaveCount(0);

  // Ca sau (cùng chi nhánh) thấy lời mời tiếp nhận và phải đối chiếu hết mới tiếp nhận được.
  await internalLogin(receiver, 'ops', 'nvvh-q1b');
  await receiver.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await receiver.goto(`${URLS.ops}/ca`);
  await receiver.getByRole('link', { name: 'Tiếp nhận ca' }).click();
  const accept = receiver.getByRole('button', { name: 'Tiếp nhận ca' });
  await expect(accept).toBeDisabled();
  const rows = receiver.getByLabel(/^Khớp ·/);
  for (let i = 0; i < (await rows.count()); i++) await rows.nth(i).check();
  await expect(accept).toBeEnabled();
  await accept.click();
  // Thành công thì về Ca của tôi, lời mời tiếp nhận biến mất và máy chủ ghi trạng thái đã tiếp nhận.
  await expect(receiver).toHaveURL(/\/ca$/, { timeout: 15_000 });
  await expect(receiver.getByRole('link', { name: 'Tiếp nhận ca' })).toHaveCount(0);
  const list = await (await fetch('http://localhost:3000/api/v1/shift-handovers', { headers: { Authorization: 'Bearer nvvh-q1b' } })).json() as { items: { status: string }[] };
  expect(list.items.map((h) => h.status)).toContain('ACKNOWLEDGED');
  expect(errors).toEqual([]);
});
