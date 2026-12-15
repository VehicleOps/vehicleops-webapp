import { formatRiskPercent } from '@vehicleops/domain';
import { isDemoApi } from '@vehicleops/internal-auth';
import { AiLabel } from '@vehicleops/ui';
import type { RiskAssessment } from './types';

/** Tỷ lệ rủi ro RP-02 cho nhân viên, luôn kèm nhãn AI. Không dùng ở màn đưa cho khách xem. */
export function RiskScore({ risk }: { risk: RiskAssessment | null }) {
  return (
    <span className="row" style={{ gap: 'var(--space-2)' }}>
      <AiLabel text="Tỷ lệ rủi ro" />
      <span>{risk ? `${formatRiskPercent(risk.score, isDemoApi())} (ngưỡng duyệt ${formatRiskPercent(risk.threshold, isDemoApi())})` : 'Chưa đủ dữ liệu'}</span>
    </span>
  );
}
