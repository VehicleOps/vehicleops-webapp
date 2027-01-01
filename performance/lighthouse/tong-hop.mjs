// Trung vị và khoảng min–max của mỗi màn × thiết bị. Chạy: node tong-hop.mjs truoc [ten-tep.csv]
import { readFileSync, writeFileSync } from 'node:fs';
const label = process.argv[2] ?? 'truoc';
const out = process.argv[3] ?? `ket-qua-${label}.csv`;
const runs = readFileSync(`results/${label}/runs.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !r.error);
const groups = Map.groupBy(runs, (r) => `${r.app}|${r.path}|${r.device}`);
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const cols = [['score', 0], ['lcp', 0], ['cls', 3], ['tbt', 0], ['fcp', 0], ['si', 0], ['ttfb', 0], ['bytes', 0], ['requests', 0]];
const rows = [['app', 'path', 'device', 'runs', ...cols.flatMap(([c]) => [c, `${c}_min`, `${c}_max`]), 'js_bytes', 'css_bytes', 'image_bytes']];
for (const [key, g] of groups) {
  const f = (c, d) => { const v = g.map((r) => r[c] ?? 0); return [median(v), Math.min(...v), Math.max(...v)].map((x) => x.toFixed(d)); };
  rows.push([...key.split('|'), g.length, ...cols.flatMap(([c, d]) => f(c, d)), ...['Script', 'Stylesheet', 'Image'].map((t) => median(g.map((r) => r.byType[t] ?? 0)))]);
}
writeFileSync(out, rows.map((r) => r.map((v) => (String(v).includes(',') ? `"${v}"` : v)).join(',')).join('\n') + '\n');
const med = (r, c) => Number(r[rows[0].indexOf(c)]);
for (const app of ['customer', 'ops', 'admin', 'policy', 'system']) {
  for (const device of ['mobile', 'desktop']) {
    const r = rows.slice(1).filter((x) => x[0] === app && x[2] === device);
    const worst = r.reduce((a, b) => (med(b, 'score') < med(a, 'score') ? b : a));
    console.log(app.padEnd(8), device.padEnd(7), `màn ${r.length}`, `điểm trung vị ${median(r.map((x) => med(x, 'score')))}`, `<90: ${r.filter((x) => med(x, 'score') < 90).length}`, `LCP>2.5s: ${r.filter((x) => med(x, 'lcp') > 2500).length}`, `CLS>0.1: ${r.filter((x) => med(x, 'cls') > 0.1).length}`, `| kém nhất ${worst[1].split('?')[0]} ${med(worst, 'score')} LCP ${med(worst, 'lcp')} CLS ${med(worst, 'cls')}`);
  }
}
console.log('lượt', runs.length, '→', out);
