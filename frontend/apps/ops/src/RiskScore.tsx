import { AiLabel } from '@vehicleops/ui';
import type { RiskAssessment } from './types';

const percent = (n: number) => `${Math.round(n * 100)}%`;

/** Tỷ lệ rủi ro RP-02 cho nhân viên, luôn kèm nhãn AI. Không dùng ở màn đưa cho khách xem. */
export function RiskScore({ risk }: { risk: RiskAssessment | null }) {
  return (
    <span className="row" style={{ gap: 'var(--space-2)' }}>
      <AiLabel text="Tỷ lệ rủi ro" />
      <span>{risk ? `${percent(risk.score)} (ngưỡng duyệt ${percent(risk.threshold)})` : 'Chưa đủ dữ liệu'}</span>
    </span>
  );
}
