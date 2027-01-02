import { expect, test, type Locator, type Page } from '@playwright/test';
import { internalLogin, resetDemo, scenario, URLS } from './helpers';

test.use({ viewport: { width: 375, height: 812 } });
test.beforeEach(resetDemo);

/** Chạm đúng tọa độ đang thấy: locator.click() tự cuộn nên không phát hiện được nút bị thanh tab che. */
async function tapWhereShown(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeEnabled();
  const box = await target.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

test('Thanh tab không che nút chính trên trang dài', async ({ page }) => {
  const { rentalOrderId: id } = (await scenario('in-progress')) as { rentalOrderId: string };
  await internalLogin(page, 'ops', 'nvvh-q1');
  await page.waitForURL((u) => !u.pathname.includes('dang-nhap'));

  await page.goto(`${URLS.ops}/don/${id}`);
  const open = page.getByRole('link', { name: 'Nhận lại xe' });
  await expect(open).toBeVisible();
  await tapWhereShown(page, open);
  await expect(page).toHaveURL(`${URLS.ops}/don/${id}/nhan-lai`);

  await page.getByLabel(/^Số km hiện tại \(ODO\)/).fill('99999');
  const energy = page.getByLabel(/^Mức nhiên liệu hoặc pin/);
  await energy.fill('70');
  await page.evaluate(() => window.scrollTo(0, 0));
  // Trang phải dài hơn màn hình thì ca này mới có ý nghĩa.
  expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);

  await tapWhereShown(page, page.getByRole('button', { name: 'Nhận lại xe' }));
  await expect(page.getByText(/Đã nhận lại xe lúc/)).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(`${URLS.ops}/don/${id}/nhan-lai`);
});
