// Đo Lighthouse cho năm ứng dụng. Xem README.md.
//   node measure.mjs --label truoc --dist results/dist-truoc [--runs 3] [--apps customer,ops] [--match /don] [--devices mobile,desktop]
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import lighthouse, { desktopConfig } from 'lighthouse';
import puppeteer from 'puppeteer-core';
import { APPS, ROUTES } from './routes.mjs';
import { seed } from './seed.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]?.startsWith('--') ? '1' : all[i + 1] ?? '1']] : a), []));
const LABEL = args.label ?? 'do';
const RUNS = Number(args.runs ?? 3);
const DEVICES = (args.devices ?? 'mobile,desktop').split(',');
const ONLY = args.apps?.split(',');
const OUT = join(HERE, 'results', LABEL);
const DIST = resolve(HERE, args.dist ?? 'results/dist');
const MOCK_PORT = 3100;
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo@12345';
mkdirSync(join(OUT, 'raw'), { recursive: true });
mkdirSync(join(OUT, 'shots'), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const busy = (port) => new Promise((ok) => {
  const s = createConnection({ port, host: 'localhost' }, () => { s.destroy(); ok(true); });
  s.on('error', () => ok(false));
});
const children = [];
const stop = (c) => { try { if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); else c.kill(); } catch { /* đã thoát */ } };
process.on('exit', () => children.forEach(stop));

async function start(port, cmd, argv, cwd, env) {
  if (await busy(port)) throw new Error(`Cổng ${port} đang được dùng bởi tiến trình khác`);
  const c = spawn(cmd, argv, { cwd, env: { ...process.env, ...env }, stdio: 'ignore' });
  children.push(c);
  for (let i = 0; i < 120; i++) { if (await busy(port)) return c; await sleep(250); }
  throw new Error(`Cổng ${port} không sẵn sàng`);
}

const slug = (r) => `${r.app}${r.path.split('?')[0].replace(/[{}]/g, '').replace(/[^\w-]+/g, '_')}`.replace(/_$/, '') || r.app;
const fill = (path, ids) => path.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(ids[k] ?? `thieu-${k}`));

async function login(page, app, role) {
  await page.goto(`http://localhost:${APPS[app]}/dang-nhap`, { waitUntil: 'load' });
  await page.waitForSelector('input[type=password]');
  await page.type('form input:not([type=password])', `${role}@vehicleops.local`);
  await page.type('input[type=password]', PASSWORD);
  await page.click('form button[type=submit]');
  await page.waitForFunction(() => location.pathname !== '/dang-nhap', { timeout: 15000 });
}

/** Mở màn như người dùng: kiểm URL cuối, tiêu đề, lỗi và chụp ảnh để so trước/sau. */
async function verify(page, url, route) {
  const out = {};
  for (const device of DEVICES) {
    const errors = [];
    const onErr = (e) => errors.push(`pageerror ${e.message}`);
    const onRes = (r) => { if (r.status() >= 400 && !r.url().endsWith('/auth/refresh')) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); };
    page.on('pageerror', onErr);
    page.on('response', onRes);
    await page.setViewport(device === 'mobile' ? { width: 375, height: 812, isMobile: true, hasTouch: true } : { width: 1350, height: 940 });
    await page.goto(url, { waitUntil: 'load' });
    await sleep(1500);
    const info = await page.evaluate(() => ({
      path: location.pathname,
      title: document.title,
      h1: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim()).join(' | '),
      text: document.querySelector('main')?.innerText.length ?? document.body.innerText.length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      banners: [...document.querySelectorAll('.banner--attention, .banner--warning')].map((b) => b.textContent.trim().slice(0, 100)),
    }));
    await page.screenshot({ path: join(OUT, 'shots', `${slug(route)}-${device}.jpg`), type: 'jpeg', quality: 70 });
    page.off('pageerror', onErr);
    page.off('response', onRes);
    out[device] = { ...info, errors };
  }
  await page.goto('about:blank');
  return out;
}

function metrics(lhr) {
  const num = (id) => lhr.audits[id]?.numericValue ?? null;
  const requests = lhr.audits['network-requests']?.details?.items ?? [];
  const bytes = {};
  for (const r of requests) bytes[r.resourceType ?? 'Other'] = (bytes[r.resourceType ?? 'Other'] ?? 0) + (r.transferSize ?? 0);
  const diag = lhr.audits.diagnostics?.details?.items?.[0] ?? {};
  const nodes = [];
  const walk = (o) => { if (!o || typeof o !== 'object') return; if (o.type === 'node') nodes.push(o.selector); else Object.values(o).forEach(walk); };
  walk(lhr.audits['lcp-breakdown-insight']?.details);
  const shifts = [];
  for (const id of ['cls-culprits-insight', 'layout-shifts']) {
    for (const i of lhr.audits[id]?.details?.items ?? []) for (const s of i.items ?? [i]) if (s.node?.selector) shifts.push([s.node.selector, Number((s.score ?? 0).toFixed?.(3) ?? 0)]);
  }
  return {
    score: Math.round((lhr.categories.performance.score ?? 0) * 100),
    fcp: num('first-contentful-paint'), lcp: num('largest-contentful-paint'), si: num('speed-index'), tbt: num('total-blocking-time'), cls: num('cumulative-layout-shift'),
    ttfb: num('server-response-time'), bytes: num('total-byte-weight'), requests: requests.length, byType: bytes,
    longTasks: diag.numTasksOver50ms ?? null, mainThread: num('mainthread-work-breakdown'), lcpNode: nodes[0] ?? null, shifts: shifts.slice(0, 4),
    warnings: lhr.runWarnings, error: lhr.runtimeError?.message ?? null, finalPath: new URL(lhr.finalDisplayedUrl).pathname,
  };
}

const runsFile = join(OUT, 'runs.jsonl');
const done = new Set(existsSync(runsFile) ? readFileSync(runsFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => !r.error && r.score !== undefined).map((r) => r.key) : []);

await start(MOCK_PORT, process.execPath, ['server.js'], join(ROOT, 'demo-api'), { PORT: String(MOCK_PORT) });
const ids = await seed(`http://localhost:${MOCK_PORT}`);
writeFileSync(join(OUT, 'ids.json'), JSON.stringify(ids, null, 2));
console.log('ids', JSON.stringify(ids));
if (args.banner) await fetch(`http://localhost:${MOCK_PORT}/demo/terms/publish`, { method: 'POST' });

const routes = ROUTES.filter((r) => (!ONLY || ONLY.includes(r.app)) && (!args.match || r.path.includes(args.match)) && (!args.paths || args.paths.split(',').includes(r.path.split('?')[0])) && (!(args.banner || args.auth) || r.role));
for (const app of Object.keys(APPS)) {
  const appRoutes = routes.filter((r) => r.app === app);
  if (!appRoutes.length) continue;
  const appDir = join(ROOT, 'frontend/apps', app);
  const server = await start(APPS[app], process.execPath, [join(appDir, 'node_modules/vite/bin/vite.js'), 'preview', '--outDir', join(DIST, app), '--port', String(APPS[app]), '--strictPort'], appDir, { VITE_API_PROXY_TARGET: `http://localhost:${MOCK_PORT}` });
  for (const role of [...new Set(appRoutes.map((r) => r.role))]) {
    // Mỗi vai trò một trình duyệt riêng: cookie refresh_token không phân biệt cổng.
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run', '--disable-extensions'] });
    const page = await browser.newPage();
    try {
      if (role) await login(page, app, role);
      for (const route of appRoutes.filter((r) => r.role === role)) {
        const url = `http://localhost:${APPS[app]}${fill(route.path, ids)}`;
        const name = slug(route);
        try {
          if (!args['no-verify']) appendFileSync(join(OUT, 'verify.jsonl'), JSON.stringify({ name, app, role, path: route.path, url, ...(await verify(page, url, route)) }) + '\n');
        } catch (e) { console.log('verify lỗi', name, e.message); }
        for (const device of DEVICES) {
          for (let run = 1; run <= RUNS; run++) {
            const key = `${name}|${device}|${run}`;
            if (done.has(key)) continue;
            const base = { key, app, role, name, path: route.path, device, run };
            try {
              const result = await lighthouse(url, { onlyCategories: ['performance'], output: 'json', disableFullPageScreenshot: true, logLevel: 'error', ...(args['block-sse'] ? { blockedUrlPatterns: ['*/api/v1/events/stream*'] } : {}) }, device === 'desktop' ? desktopConfig : undefined, page);
              const m = metrics(result.lhr);
              // Mất phiên giữa chừng thì Lighthouse đo nhầm trang đăng nhập: bỏ lượt, đăng nhập lại. Chạy lại lệnh sẽ đo bù.
              if (role && m.finalPath === '/dang-nhap') { await login(page, app, role); throw new Error('Mất phiên, lượt này đo nhầm trang đăng nhập'); }
              appendFileSync(runsFile, JSON.stringify({ ...base, ...m }) + '\n');
              if (run === 1) writeFileSync(join(OUT, 'raw', `${name}-${device}.json`), result.report);
              console.log(key, m.score, 'LCP', Math.round(m.lcp), 'CLS', m.cls?.toFixed(3), 'TBT', Math.round(m.tbt), m.warnings.length ? 'WARN' : '');
            } catch (e) {
              appendFileSync(runsFile, JSON.stringify({ ...base, error: e.message }) + '\n');
              console.log(key, 'LỖI', e.message);
            }
          }
        }
      }
    } finally { await browser.close(); }
  }
  stop(server);
  await sleep(500);
}
console.log('XONG');
process.exit(0);
