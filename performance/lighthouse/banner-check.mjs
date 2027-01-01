// Kiểm ConsentBanner ở 375x812 và 1440x900: chiều cao, thanh nút, cuộn hết trang, tiêu điểm bàn phím, lớp chồng, ảnh chụp.
//   node banner-check.mjs --dist results/dist-m2
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { seed } from './seed.mjs';
import { CHROME, HERE, login, sleep, startMock, startPreview } from './lib.mjs';

const dist = resolve(HERE, process.argv[process.argv.indexOf('--dist') + 1]);
const OUT = join(HERE, 'results/banner');
mkdirSync(OUT, { recursive: true });
const mock = await startMock();
const ids = await seed(mock.url);
await fetch(`${mock.url}/demo/terms/publish`, { method: 'POST' });
await startPreview('customer', dist);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
await login(page, 'customer', 'kh1');
await page.setRequestInterception(true);
page.on('request', (r) => void (r.url().includes('/events/stream') ? r.abort() : r.continue()));
const pages = [
  ['hop-dong', `/don/${ids.confirmed}/hop-dong`], ['dat-xe', `/dat-xe?model=VF5&branch=CN-Q3&from=${ids.from}&to=${ids.to}`],
  ['chi-tiet-don', `/don/${ids.confirmed}`], ['tai-khoan', '/tai-khoan'],
  ...(process.argv.includes('--them') ? [['gia-han', `/don/${ids.inProgress}/gia-han`], ['su-co-moi', `/don/${ids.inProgress}/su-co/moi`], ['danh-gia', `/don/${ids.settled}/danh-gia`], ['sua', '/tai-khoan/sua'], ['mat-khau', '/tai-khoan/mat-khau']] : []),
];
const probe = () => {
  const bar = document.querySelector('.consent-bar').getBoundingClientRect();
  const action = document.querySelector('.action-bar');
  const sticky = action && getComputedStyle(action).position === 'sticky' ? action.getBoundingClientRect() : null;
  const controls = [...document.querySelectorAll('main button, main a[href], main input, main select, main textarea, main summary')];
  const hit = (el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.bottom > bar.top && r.top < innerHeight; };
  return {
    banner: Math.round(bar.height), action: sticky ? Math.round(sticky.height) : 0,
    ratio: Math.round(((bar.height + (sticky?.height ?? 0)) / innerHeight) * 100),
    actionOverlap: sticky ? Math.max(0, Math.round(sticky.bottom - bar.top)) : 0,
    covered: controls.filter(hit).map((el) => el.textContent.trim().slice(0, 30) || el.tagName),
  };
};
await page.setViewport({ width: 1440, height: 900 });
for (const [name, path, label] of [['chi-tiet-don', `/don/${ids.confirmed}`, 'Ký và đặt cọc'], ['hop-dong', `/don/${ids.confirmed}/hop-dong`, null]]) {
  await page.goto('about:blank');
  await page.goto('http://localhost:5271' + path);
  await page.waitForSelector('.consent-bar');
  await sleep(1500);
  console.log('1440x900', name, JSON.stringify(await page.evaluate((text) => {
    const bar = document.querySelector('.consent-bar').getBoundingClientRect();
    const el = text && [...document.querySelectorAll('main a, main button')].find((b) => b.textContent.trim() === text);
    const r = el?.getBoundingClientRect();
    return { bannerTop: Math.round(bar.top), bannerCao: Math.round(bar.height), nut: r ? [Math.round(r.top), Math.round(r.bottom)] : null, thayNgay: r ? r.bottom <= innerHeight : null };
  }, label)));
  await page.screenshot({ path: join(OUT, `1440-${name}.png`) });
}
for (const [w, h] of [[375, 812]]) {
  await page.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500 });
  for (const [name, path] of pages) {
    await page.goto('about:blank');
    await page.goto('http://localhost:5271' + path);
    await page.waitForSelector('.consent-bar');
    await sleep(1500);
    const top = await page.evaluate(probe);
    await page.screenshot({ path: join(OUT, `${w}-${name}.png`) });
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await sleep(400);
    const end = await page.evaluate(() => {
      const bar = document.querySelector('.consent-bar').getBoundingClientRect();
      return Math.round(bar.top - document.querySelector('.footer').getBoundingClientRect().bottom);
    });
    await page.screenshot({ path: join(OUT, `${w}-${name}-cuoi.png`) });
    await page.evaluate(() => { scrollTo(0, 0); document.activeElement?.blur(); });
    const hidden = [];
    for (let i = 0; i < 45; i++) {
      await page.keyboard.press('Tab');
      const bad = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body || el.closest('.consent-bar') || el.closest('.nav')) return null;
        const r = el.getBoundingClientRect(), bar = document.querySelector('.consent-bar').getBoundingClientRect();
        return r.bottom > bar.top + 1 ? `${el.textContent.trim().slice(0, 30) || el.tagName} (${Math.round(r.bottom - bar.top)}px)` : null;
      });
      if (bad) hidden.push(bad);
    }
    console.log(w, name, JSON.stringify({ ...top, footerCachBanner: end, tieuDiemBiChe: [...new Set(hidden)] }));
  }
}
await page.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
await page.goto('http://localhost:5271/tai-khoan');
await page.waitForSelector('.consent-bar');
await page.click('button[aria-label="Mở menu"]');
await sleep(300);
console.log('menu trượt che banner:', await page.evaluate(() => !document.elementFromPoint(20, innerHeight - 20).closest('.consent-bar')));
await browser.close();
process.exit(0);
