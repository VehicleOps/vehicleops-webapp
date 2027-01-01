// Tóm tắt shifts.jsonl: CLS từng màn và nguồn của các dịch chuyển đáng kể.
import { readFileSync } from 'node:fs';
const rows = readFileSync(`results/${process.argv[2]}/shifts.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
for (const r of rows) {
  const big = r.shifts.filter((s) => s.value >= 0.02).map((s) => `${s.value}: ${s.sources.map((x) => `${x.node.slice(0, 40)} y${x.from[1]}→${x.to[1]}${x.from[3] !== x.to[3] ? ` h${x.from[3]}→${x.to[3]}` : ''}`).join(' & ')}`);
  console.log(`${r.cls.toFixed(3)} ${r.device[0]} ${r.path.split('?')[0]}${big.length ? `\n     ${big.join('\n     ')}` : ''}`);
}
