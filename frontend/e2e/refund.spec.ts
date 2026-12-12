import { expect, test } from '@playwright/test';
import { internalLogin, resetDemo, scenario, URLS } from './helpers';

test.beforeEach(resetDemo);

async function refundOf(orderId: string, token: string) {
  const res = await fetch(`http://localhost:3000/api/v1/refunds?rentalOrderId=${orderId}`, { headers: { authorization: `Bearer ${token}` } });
  return ((await res.json()) as { items: { status: string; manualMethod: string | null; reference: string | null }[] }).items[0];
}

test('cổng thanh toán từ chối hoàn tiền: ROM chuyển khoản rồi ghi mã chứng từ ở chi tiết đơn', async ({ page }) => {
  const { rentalOrderId } = (await scenario('refund-failed')) as { rentalOrderId: string };
  await internalLogin(page, 'admin', 'rom1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.admin}/don/${rentalOrderId}`);
  const section = page.getByRole('region', { name: 'Hoàn tiền' });
  await expect(section.getByText('Hoàn không thành công')).toBeVisible();
  await section.getByRole('button', { name: 'Ghi nhận đã chuyển khoản' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Mã chứng từ chuyển khoản/).fill('VCB-0012');
  await dialog.getByRole('button', { name: 'Ghi nhận đã hoàn' }).click();
  await expect(section.getByText(/mã chứng từ VCB-0012/)).toBeVisible();
  await expect(section.getByText('Đã hoàn')).toBeVisible();
  const r = await refundOf(rentalOrderId, 'rom1');
  expect(r).toMatchObject({ status: 'SUCCEEDED', manualMethod: 'BANK_TRANSFER', reference: 'VCB-0012' });
});

test('cọc thu tiền mặt: NVVH chi tiền hoàn tại quầy ở chi tiết đơn', async ({ page }) => {
  const { rentalOrderId } = (await scenario('refund-cash')) as { rentalOrderId: string };
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));
  await page.goto(`${URLS.ops}/don/${rentalOrderId}`);
  const section = page.getByRole('region', { name: 'Hoàn tiền' });
  await expect(section.getByText('Tiền mặt tại quầy')).toBeVisible();
  await section.getByRole('button', { name: 'Chi tiền hoàn' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Chi / }).click();
  await expect(section.getByText(/Đã ghi nhận chi hoàn/)).toBeVisible();
  await expect(section.getByRole('button', { name: 'Chi tiền hoàn' })).toHaveCount(0);
  const r = await refundOf(rentalOrderId, 'nvvh-q1');
  expect(r).toMatchObject({ status: 'SUCCEEDED', manualMethod: 'CASH' });
});
