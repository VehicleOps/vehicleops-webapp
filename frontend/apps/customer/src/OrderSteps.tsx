import { ORDER_STEPS } from './orderProgress';

/** Tiến trình vẽ bằng vạch đường; chỉ để nhìn, nhãn trạng thái vẫn là nguồn chính. */
export function OrderProgress({ current }: { current: number }) {
  return (
    <ol className="progress" aria-label="Tiến trình đơn">
      {ORDER_STEPS.map((label, i) => (
        <li key={label} className={i + 1 < current ? 'progress__step progress__step--done' : i + 1 === current ? 'progress__step progress__step--current' : 'progress__step'} aria-current={i + 1 === current ? 'step' : undefined}>
          {label}
        </li>
      ))}
    </ol>
  );
}
