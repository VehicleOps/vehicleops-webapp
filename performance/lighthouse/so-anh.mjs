// So ảnh hai bản build trên mọi màn (phông đã tải, đồng hồ đứng yên). Chạy: node so-anh.mjs results/dist-a results/dist-b
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { APPS, ROUTES } from './routes.mjs';
import { seed } from './seed.mjs';
import { CHROME, HERE, fill, login, slug, sleep, startMock, startPreview, stop } from './lib.mjs';

const [a, b] = process.argv.slice(2).map((p) => resolve(HERE, p));
const OUT = join(HERE, 'results/so-anh');
mkdirSync(OUT, { recursive: true });
const mock = await startMock();
const ids = await seed(mock.url);
const NOW = Date.now();
const freeze = (now) => {
  const Real = Date;
  globalThis.Date = class extends Real { constructor(...x) { super(...(x.length ? x : [now])); } static now() { return now; } };
};
const shots = [new Map(), new Map()];
for (const app of Object.keys(APPS)) {
  for (const [i, dist] of [a, b].entries()) {
    const server = await startPreview(app, dist);
    for (const role of [...new Set(ROUTES.filter((r) => r.app === app).map((r) => r.role))]) {
      const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--font-render-hinting=none', '--hide-scrollbars'] });
      const page = await browser.newPage();
      if (role) await login(page, app, role);
      await page.setRequestInterception(true);
      page.on('request', (r) => void (r.url().includes('/events/stream') ? r.abort() : r.continue()));
      await page.evaluateOnNewDocument(freeze, NOW);
      await page.evaluateOnNewDocument(() => document.addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>*{animation:none!important;transition:none!important;caret-color:transparent!important}</style>')));
      for (const route of ROUTES.filter((r) => r.app === app && r.role === role && new RegExp(process.env.MATCH ?? '.').test(r.path))) {
        for (const [w, h] of [[1440, 900], [375, 812]]) {
          await page.goto('about:blank');
          await page.setViewport({ width: w, height: h });
          await page.goto(`http://localhost:${APPS[app]}${fill(route.path, ids)}`, { waitUntil: 'load' });
          await sleep(900);
          await page.evaluate(() => document.fonts.ready);
          shots[i].set(`${slug(route)}-${w}`, await page.screenshot());
        }
      }
      await browser.close();
    }
    stop(server);
    await sleep(500);
  }
}
const diff = [...shots[0].keys()].filter((k) => !shots[0].get(k).equals(shots[1].get(k)));
for (const k of diff) for (const i of [0, 1]) writeFileSync(join(OUT, `${k}-${i ? 'sau' : 'truoc'}.png`), shots[i].get(k));
console.log(`ảnh ${shots[0].size}, khác ${diff.length}`, diff.join(' '));
process.exit(0);
