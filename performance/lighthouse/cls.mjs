// Ghi từng layout shift bằng PerformanceObserver, có làm chậm API. Chạy: node cls.mjs --label cls-truoc --dist results/dist-truoc
//   --delay 1200 (ms cho mọi /api), --banner (phát hành điều khoản mới để ConsentBanner hiện), --late (/me/consents chậm gấp ba)
//   --no-cache (tắt cache trình duyệt), --net (mạng chậm giả lập: 150 ms, 1,6 Mbps), --runs 3, --devices desktop, --match <một phần đường dẫn>, --auth (chỉ màn cần đăng nhập)
import { appendFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { APPS, ROUTES } from './routes.mjs';
import { seed } from './seed.mjs';
import { CHROME, HERE, fill, login, slug, sleep, startMock, startPreview, stop } from './lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]?.startsWith('--') ? '1' : all[i + 1] ?? '1']] : a), []));
const OUT = join(HERE, 'results', args.label ?? 'cls');
const DIST = resolve(HERE, args.dist ?? 'results/dist');
const DELAY = Number(args.delay ?? 1200);
const APP = args.app ?? 'customer';
const RUNS = Number(args.runs ?? 1);
const DEVICES = (args.devices ?? 'desktop,mobile').split(',');
const SIZES = { desktop: { width: 1440, height: 900 }, mobile: { width: 375, height: 812, isMobile: true, hasTouch: true } };
mkdirSync(OUT, { recursive: true });
rmSync(join(OUT, 'shifts.jsonl'), { force: true });

function observe() {
  window.__shifts = [];
  window.__lcp = null;
  new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__lcp = Math.round(e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true });
  const desc = (n) => {
    if (!n) return '(đã gỡ)';
    const el = n.nodeType === 1 ? n : n.parentElement;
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
    return el.tagName.toLowerCase() + cls;
  };
  const box = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__shifts.push({ value: Number(e.value.toFixed(4)), at: Math.round(e.startTime), sources: (e.sources ?? []).map((s) => ({ node: desc(s.node), from: box(s.previousRect), to: box(s.currentRect) })) });
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

/** CLS theo cửa sổ phiên: nghỉ dưới 1 giây, dài tối đa 5 giây, lấy cửa sổ lớn nhất. */
function cls(shifts) {
  let max = 0, sum = 0, first = 0, last = 0;
  for (const s of shifts) {
    if (sum && s.at - last < 1000 && s.at - first < 5000) sum += s.value;
    else { sum = s.value; first = s.at; }
    last = s.at;
    max = Math.max(max, sum);
  }
  return Number(max.toFixed(4));
}

const mock = await startMock();
const ids = await seed(mock.url);
if (args.banner) await fetch(`${mock.url}/demo/terms/publish`, { method: 'POST' });
const server = await startPreview(APP, DIST);
const routes = ROUTES.filter((r) => r.app === APP && (!args.match || r.path.includes(args.match)) && (!(args.banner || args.auth) || r.role));
for (const role of [...new Set(routes.map((r) => r.role))]) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage();
  if (role) await login(page, APP, role);
  if (args['no-cache']) await page.setCacheEnabled(false);
  if (args.net) await page.emulateNetworkConditions({ latency: 150, download: 200_000, upload: 94_000 });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/events/stream')) return void req.abort();
    if (args['late-font'] && path.endsWith('.woff2')) return void setTimeout(() => void req.continue().catch(() => {}), 2000);
    if (!path.startsWith('/api/')) return void req.continue();
    setTimeout(() => void req.continue().catch(() => {}), args.late && path.endsWith('/me/consents') ? DELAY * 3 : DELAY);
  });
  await page.evaluateOnNewDocument(observe);
  for (const route of routes.filter((r) => r.role === role)) {
    for (const device of DEVICES) {
      const cls_ = [], lcp = [];
      for (let run = 1; run <= RUNS; run++) {
        await page.goto('about:blank');
        await page.setViewport(SIZES[device]);
        await page.goto(`http://localhost:${APPS[APP]}${fill(route.path, ids)}`, { waitUntil: 'load' });
        await sleep(DELAY * (args.late ? 5 : 4) + 900 + (args.net ? 5000 : 0));
        const { shifts, largest } = await page.evaluate(() => ({ shifts: window.__shifts, largest: window.__lcp }));
        const total = cls(shifts);
        cls_.push(total);
        lcp.push(largest);
        appendFileSync(join(OUT, 'shifts.jsonl'), JSON.stringify({ name: slug(route), path: route.path, device, run, cls: total, lcp: largest, shifts }) + '\n');
      }
      console.log(slug(route), device, 'CLS', cls_.join(' '), 'LCP', lcp.join(' '));
    }
  }
  await browser.close();
}
stop(server);
process.exit(0);
