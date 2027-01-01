// Phần dùng chung của các script đo: bật mock và vite preview trên cổng riêng, đăng nhập, đặt tên màn.
import { spawn, execFileSync } from 'node:child_process';
import { createConnection } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS } from './routes.mjs';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, '../..');
export const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const MOCK_PORT = 3100;
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo@12345';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const slug = (r) => `${r.app}${r.path.split('?')[0].replace(/[{}]/g, '').replace(/[^\w-]+/g, '_')}`.replace(/_$/, '') || r.app;
export const fill = (path, ids) => path.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(ids[k] ?? `thieu-${k}`));

const busy = (port) => new Promise((ok) => {
  const s = createConnection({ port, host: 'localhost' }, () => { s.destroy(); ok(true); });
  s.on('error', () => ok(false));
});
const children = [];
export const stop = (c) => { try { if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); else c.kill(); } catch { /* đã thoát */ } };
process.on('exit', () => children.forEach(stop));

async function start(port, argv, cwd, env) {
  if (await busy(port)) throw new Error(`Cổng ${port} đang được dùng bởi tiến trình khác`);
  const c = spawn(process.execPath, argv, { cwd, env: { ...process.env, ...env }, stdio: 'ignore' });
  children.push(c);
  for (let i = 0; i < 120; i++) { if (await busy(port)) return c; await sleep(250); }
  throw new Error(`Cổng ${port} không sẵn sàng`);
}

export async function startMock() {
  const process_ = await start(MOCK_PORT, ['server.js'], join(ROOT, 'demo-api'), { PORT: String(MOCK_PORT) });
  return { process: process_, url: `http://localhost:${MOCK_PORT}` };
}

export function startPreview(app, dist) {
  const appDir = join(ROOT, 'frontend/apps', app);
  return start(APPS[app], [join(appDir, 'node_modules/vite/bin/vite.js'), 'preview', '--outDir', join(dist, app), '--port', String(APPS[app]), '--strictPort'], appDir, { VITE_API_PROXY_TARGET: `http://localhost:${MOCK_PORT}` });
}

export async function login(page, app, role) {
  await page.goto(`http://localhost:${APPS[app]}/dang-nhap`, { waitUntil: 'load' });
  await page.waitForSelector('input[type=password]');
  await page.type('form input:not([type=password])', `${role}@vehicleops.local`);
  await page.type('input[type=password]', PASSWORD);
  await page.click('form button[type=submit]');
  await page.waitForFunction(() => location.pathname !== '/dang-nhap', { timeout: 15000 });
}
