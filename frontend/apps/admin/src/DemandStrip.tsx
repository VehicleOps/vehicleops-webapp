import { useQuery } from '@tanstack/react-query';
import { AiLabel } from '@vehicleops/ui';
import { internalApi, isDemoApi } from '@vehicleops/internal-auth';
import type { DemandDay } from './types';

const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Dải dự báo nhu cầu theo ngày của chi nhánh (QT-08a, QT-11): mỗi ngày một ô, ngày đông tô nổi, ngày bình thường
 * là ngày gợi ý. Chỉ tham khảo, có nhãn AI (Mục 19.18).
 */
export function DemandStrip({ branchId, days = 14, onPick }: { branchId: string; days?: number; onPick?: (isoDate: string) => void }) {
  const q = useQuery({
    enabled: isDemoApi(),
    queryKey: ['demand-forecasts', branchId, days],
    queryFn: async () => (await internalApi.get<{ items: DemandDay[] }>('/demand-forecasts', { query: { branchId, days } })).data.items,
  });
  if (!q.data?.length) {
    const message = !isDemoApi() ? 'Chưa có dữ liệu dự báo cho chi nhánh này.'
      : q.isPending ? 'Đang tải dự báo…' : q.isError ? 'Chưa tải được dự báo.' : 'Chưa có dữ liệu dự báo cho chi nhánh này.';
    return (
      <section className="card stack" aria-label="Dự báo nhu cầu">
        <h3 className="text-title" style={{ margin: 0 }}>Dự báo nhu cầu</h3>
        <p className="text-muted" style={{ margin: 0 }}>{message}</p>
      </section>
    );
  }
  return (
    <section className="card stack" aria-label="Dự báo nhu cầu">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3 className="text-title" style={{ margin: 0 }}>Dự báo nhu cầu</h3>
        <AiLabel text="Dự báo mô phỏng, chỉ tham khảo" />
      </div>
      <ul className="demand-strip">
        {q.data.map((d) => {
          const cell = (
            <>
              <span className="text-small">{day(d.date)}</span>
              <span className="text-body-strong">{d.expectedOrders}</span>
              <span className="text-small">{d.level === 'HIGH' ? 'Đông' : 'Bình thường'}</span>
            </>
          );
          return (
            <li key={d.date} className={`demand-strip__day${d.level === 'HIGH' ? ' demand-strip__day--high' : ''}`}>
              {onPick ? <button type="button" onClick={() => onPick(d.date)} aria-label={`Chọn ngày ${day(d.date)}`}>{cell}</button> : cell}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
