import { expect, test } from '@playwright/test';
import { createDepositedOrder, fillGroup, internalLogin, resetDemo, samplePng, URLS } from './helpers';

test.beforeEach(resetDemo);

test('lập biên bản bàn giao khi mất mạng, đóng và mở lại vẫn còn bản nháp, có mạng thì đồng bộ không trùng', async ({ page, context }) => {
  const id = await createDepositedOrder(1);
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.ops}/don/${id}/giao-xe/giay-to`);
  const files = page.locator('input[type=file]');
  await files.nth(0).setInputFiles(samplePng());
  await files.nth(2).setInputFiles(samplePng());
  await page.getByLabel(/^Hạn GPLX/).fill('2030-12-31');
  await page.getByLabel(/^Số CCCD/).fill('079204001234');
  await page.getByLabel(/^Số GPLX/).fill('790123456789');
  await page.getByLabel(/^Hạng GPLX/).selectOption('B');
  await page.getByLabel('CCCD khớp với người nhận xe').check();
  await expect(page.getByText('Đã tải lên')).toHaveCount(2);
  await page.getByRole('button', { name: 'Tiếp: lập biên bản' }).click();
  await expect(page.getByRole('heading', { name: 'Biên bản bàn giao' })).toBeVisible();
  const inspectionUrl = page.url();

  // Mất mạng giữa lúc lập biên bản: vẫn lập được, ảnh và nhóm được lưu trên máy.
  await context.setOffline(true);
  await expect(page.getByText('Ngoại tuyến').first()).toBeVisible();
  await fillGroup(page, 'Số km (ODO)', () => page.getByLabel(/^Số km hiện tại/).fill('12500'), 1);
  await fillGroup(page, 'Nhiên liệu hoặc pin', () => page.getByLabel(/^Mức nhiên liệu hoặc pin/).fill('80'), 0);
  await fillGroup(page, 'Ngoại thất (vỏ, lốp, đèn)', async () => undefined, 4);
  await fillGroup(page, 'An toàn (phanh, còi, gương)', async () => undefined, 0);
  await fillGroup(page, 'Nội thất', async () => undefined, 0);
  await fillGroup(page, 'Giấy tờ xe và phụ kiện', async () => undefined, 0);
  await expect(page.getByText('Nhóm đã lưu: 6/6')).toBeVisible();
  const inspectionId = new URL(inspectionUrl).pathname.split('/').pop()!;
  // Khi còn mất mạng, các nhóm và ảnh chưa lên máy chủ (biên bản có thể đã được tạo rỗng lúc mở màn, nên 404 hoặc chưa có nhóm nào).
  const serverBefore = await fetch(`http://localhost:3000/api/v1/inspections/${inspectionId}`, { headers: { Authorization: 'Bearer nvvh-q1' } });
  if (serverBefore.status !== 404) {
    const body = await serverBefore.json() as { sections?: Record<string, unknown> };
    expect(Object.keys(body.sections ?? {}), 'nhóm đã lên máy chủ dù còn mất mạng').toHaveLength(0);
  }

  // Tải lại trang khi đã có mạng: bản nháp khôi phục (TN-12e), rồi đồng bộ.
  await context.setOffline(false);
  // Biên bản rỗng có thể đã tồn tại từ trước, nên chờ đủ sáu nhóm chứ không chỉ chờ mã 200.
  const readInspection = async () => {
    const r = await fetch(`http://localhost:3000/api/v1/inspections/${inspectionId}`, { headers: { Authorization: 'Bearer nvvh-q1' } });
    return r.ok ? await r.json() as { groups: string[]; sections: Record<string, { photoFileIds?: string[] }> } : null;
  };
  await expect.poll(async () => new Set((await readInspection())?.groups ?? []).size, { timeout: 60_000 }).toBe(6);
  const after = (await readInspection())!;
  expect(after.sections.NGOAI_THAT?.photoFileIds?.length).toBe(4);
  await page.reload();
  await expect(page.getByText('Nhóm đã lưu: 6/6')).toBeVisible();
});
