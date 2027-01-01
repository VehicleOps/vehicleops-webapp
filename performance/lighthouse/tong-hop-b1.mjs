// Bảng bước 1: CLS và LCP trung vị (PerformanceObserver) theo màn, và các so sánh phụ. Ghi buoc-1.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const load = (label) => {
  const f = `results/${label}/shifts.jsonl`;
  if (!existsSync(f)) return new Map();
  return Map.groupBy(readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), (r) => `${r.path.split('?')[0]}|${r.device}`);
};
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const cell = (m, key, field) => (m.has(key) ? median(m.get(key).map((r) => r[field])) : null);
const fmt = (v, field) => (v === null ? '—' : field === 'cls' ? v.toFixed(3) : String(Math.round(v)));
const arrow = (a, b, key, field) => (a.has(key) || b.has(key) ? `${fmt(cell(a, key, field), field)} → ${fmt(cell(b, key, field), field)}` : '—');
const [t, tb, m, mb] = ['b1-truoc', 'b1-truoc-banner', 'b1-m4', 'b1-m4-banner'].map(load);
const paths = [...new Set([...t.keys()].map((k) => k.split('|')[0]))];
let md = '';
for (const [field, title] of [['cls', 'CLS'], ['lcp', 'LCP (ms)']]) {
  md += `\n## ${title}\n\n| Màn | 1440, không banner | 1440, có banner | 375, không banner | 375, có banner |\n|---|---|---|---|---|\n`;
  for (const p of paths) md += `| \`${p}\` | ${['desktop', 'mobile'].flatMap((d) => [arrow(t, m, `${p}|${d}`, field), arrow(tb, mb, `${p}|${d}`, field)]).join(' | ')} |\n`;
}
writeFileSync('buoc-1.md', `# Bước 1: CLS và LCP trang khách\n\nBản build, mock riêng, API chậm 600 ms, trung vị 3 lượt. Trước → sau.\n${md}`);
console.log(md);
console.log('CLS>0.1 sau:', [m, mb].flatMap((x, i) => [...x].filter(([, g]) => median(g.map((r) => r.cls)) > 0.1).map(([k]) => `${k}${i ? ' banner' : ''}`)));

console.log('\n## Giữ khung xương: LCP 1440 (m3 dính đáy không chờ → m4)');
for (const [a, b, name] of [['b1-m3', 'b1-m4', 'không banner, API 600'], ['b1-m3-banner', 'b1-m4-banner', 'có banner, API 600'], ['b1-m3-tre', 'b1-m4-tre', 'consents trễ 3600, API 1200']]) {
  const x = load(a), y = load(b);
  const rows = [...x.keys()].filter((k) => k.endsWith('|desktop') && y.has(k)).map((k) => [k.split('|')[0], cell(x, k, 'lcp'), cell(y, k, 'lcp'), cell(x, k, 'cls'), cell(y, k, 'cls')]);
  const d = rows.map((r) => r[2] - r[1]);
  console.log(name, 'màn', rows.length, 'chênh LCP trung vị', Math.round(median(d)), 'lớn nhất', Math.round(Math.max(...d)), '| >200ms:', rows.filter((r) => r[2] - r[1] > 200).map((r) => `${r[0]} ${r[1]}→${r[2]}`).join(', ') || 'không', '| CLS lớn nhất', Math.max(...rows.map((r) => r[3])).toFixed(3), '→', Math.max(...rows.map((r) => r[4])).toFixed(3));
}
console.log('\n## Lighthouse desktop, đã đăng nhập (m3 → m4)');
for (const s of ['', '-banner']) {
  const read = (l) => Map.groupBy(readFileSync(`results/${l}/runs.jsonl`, 'utf8').trim().split('\n').map((x) => JSON.parse(x)).filter((r) => !r.error), (r) => r.path.split('?')[0]);
  const x = read(`lh-m3${s}`), y = read(`lh-m4${s}`);
  const rows = [...x.keys()].filter((k) => y.has(k)).map((k) => [k, median(x.get(k).map((r) => r.lcp)), median(y.get(k).map((r) => r.lcp))]);
  const d = rows.map((r) => r[2] - r[1]);
  console.log(s || '(không banner)', 'màn', rows.length, 'chênh trung vị', Math.round(median(d)), 'lớn nhất', Math.round(Math.max(...d)), '|', rows.filter((r) => r[2] - r[1] > 100).map((r) => `${r[0]} ${Math.round(r[1])}→${Math.round(r[2])}`).join(', '));
}
console.log('\n## Mục 4: 1440, API 1200, 5 lượt');
for (const [k, suf] of [['/dang-nhap', 'dn'], ['/don/{settled}', 'don']]) {
  for (const b of ['truoc', 'm4']) {
    const g = load(`b4-${b}-${suf}`).get(`${k}|desktop`);
    console.log(k, b, 'CLS', g.map((r) => r.cls).join(' '), 'trung vị', median(g.map((r) => r.cls)));
    for (const r of g.slice(0, 2)) for (const s of r.shifts.filter((s) => s.value >= 0.01)) console.log('    ', s.value, '@', s.at, s.sources.map((x) => `${x.node.slice(0, 40)} [y ${x.from[1]}→${x.to[1]} h ${x.from[3]}→${x.to[3]}]`).join(' ; '));
  }
}
