// Nguồn dịch chuyển của đơn đã tất toán ở 375 px. Chạy: node do-dich.mjs <dist> [số lượt]
import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
import { seed } from './seed.mjs';
import { CHROME, HERE, login, sleep, startMock, startPreview, stop } from './lib.mjs';
const mock = await startMock(); const ids = await seed(mock.url);
const server = await startPreview('customer', resolve(HERE, process.argv[2]));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage(); await login(page, 'customer', 'kh1');
await page.setRequestInterception(true);
page.on('request', (r) => { const p = new URL(r.url()).pathname; if (p.endsWith('/events/stream')) return void r.abort(); if (!p.startsWith('/api/')) return void r.continue(); setTimeout(() => void r.continue().catch(() => {}), 600); });
await page.evaluateOnNewDocument(() => {
  window.__s = []; window.__snap = [];
  const name = (n) => { if (!n) return '(đã gỡ)'; const e = n.nodeType === 1 ? n : n.parentElement; return `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}[${e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 24)}]`; };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__s.push({ v: e.value, at: Math.round(e.startTime), s: (e.sources ?? []).map((x) => `${name(x.node)} y${Math.round(x.previousRect.y)}→${Math.round(x.currentRect.y)} h${Math.round(x.previousRect.height)}→${Math.round(x.currentRect.height)}`) }); }).observe({ type: 'layout-shift', buffered: true });
  let last = '';
  new MutationObserver(() => {
    const m = document.querySelector('main'); if (!m) return;
    const now = [...m.querySelectorAll('.photo, section, .split-main > .stack, [role=status], .steps, ol')].map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName === 'SECTION' ? e.getAttribute('aria-label') : String(e.className).split(' ')[0] || e.tagName}@${Math.round(r.y)}+${Math.round(r.height)}`; }).join(' ');
    if (now !== last) { last = now; window.__snap.push(`${Math.round(performance.now())} ${now}`); }
  }).observe(document, { subtree: true, childList: true });
});
await page.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
const all = [];
for (let i = 0; i < Number(process.argv[3] ?? 5); i++) {
  await page.goto('about:blank'); await page.goto(`http://localhost:5271/don/${ids.settled}`); await sleep(4500);
  const { s, snap } = await page.evaluate(() => ({ s: window.__s, snap: window.__snap }));
  all.push(s.reduce((a, b) => a + b.v, 0));
  if (i === 0) { console.log(snap.join('\n')); for (const x of s) console.log('SHIFT', x.v.toFixed(3), x.at, x.s.join(' ; ')); }
}
console.log('tổng', all.map((v) => v.toFixed(3)).join(' '), 'trung vị', [...all].sort()[all.length >> 1].toFixed(3));
await browser.close(); stop(server); process.exit(0);
