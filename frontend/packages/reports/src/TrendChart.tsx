import { chartMarks } from './highlight';

const W = 640;
const H = 180;
const PAD = 24;

/** Biểu đồ cột theo ngày bằng SVG, đánh dấu ngày cao nhất, thấp nhất và ngày lệch quá 25% so với trung bình. */
export function TrendChart({ title, points, format, emptyText }: { title: string; points: { label: string; value: number }[]; format: (n: number) => string; emptyText?: string }) {
  const values = points.map((p) => p.value);
  const { max, min, outliers } = chartMarks(values);
  const top = Math.max(...values, 1);
  const slot = (W - PAD * 2) / Math.max(points.length, 1);
  const bar = Math.min(40, slot * 0.6);
  const flat = values.every((v) => v === 0);
  const marked = (i: number) => !flat && (i === max || i === min || outliers.has(i));
  const note = (i: number) => [i === max ? 'cao nhất' : '', i === min ? 'thấp nhất' : '', outliers.has(i) ? 'lệch quá 25% so với trung bình' : ''].filter(Boolean).join(', ');
  return (
    <figure className="trend-chart" aria-label={title}>
      <figcaption className="text-title">{title}</figcaption>
      {flat && emptyText ? <p className="trend-chart__empty">{emptyText}</p> : null}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}, ${points.length} ngày`}>
        {points.map((p, i) => {
          const h = ((H - PAD * 2) * p.value) / top;
          const x = PAD + slot * i + (slot - bar) / 2;
          return (
            <g key={p.label}>
              <title>{`${p.label}: ${format(p.value)}${marked(i) ? ` (${note(i)})` : ''}`}</title>
              <rect x={x} y={H - PAD - h} width={bar} height={Math.max(h, 1)} rx={3} className={marked(i) ? 'trend-chart__bar trend-chart__bar--mark' : 'trend-chart__bar'} />
              {marked(i) ? <text x={x + bar / 2} y={H - PAD - h - 4} textAnchor="middle" className="trend-chart__mark">{i === max ? 'Cao nhất' : i === min ? 'Thấp nhất' : '!'}</text> : null}
              <text x={x + bar / 2} y={H - 6} textAnchor="middle" className="trend-chart__axis">{p.label}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
