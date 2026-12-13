import { Link } from 'react-router';
import { formatMoney, fuelLabel, transmissionLabel, vehicleTypeLabel } from '@vehicleops/domain';
import { StatusBadge } from '@vehicleops/ui';
import type { VehicleModel } from '../api/types';
import { VehiclePhoto } from '../VehiclePhoto';

export interface ModelCardProps {
  model: VehicleModel;
  to: string;
  /** Hiện nhãn "Còn xe trống" khi kết quả đã lọc theo thời gian. */
  showAvailable?: boolean;
}

/** Thẻ mẫu xe: không hiện biển số hay số xe cụ thể (BR-S37). Ảnh mẫu xe chưa có trong API nên dùng khung ảnh trống. */
export function ModelCard({ model, to, showAvailable = false }: ModelCardProps) {
  return (
    <Link to={to} className="model-card">
      <VehiclePhoto type={model.type} />
      <div className="model-card__body">
        <div className="row row--between">
          <p className="text-title" style={{ margin: 0 }}>{model.name}</p>
          <StatusBadge tone="neutral" label={vehicleTypeLabel(model.type)} />
        </div>
        <p className="text-small text-muted" style={{ margin: 0 }}>
          {model.seats} chỗ · {fuelLabel(model.fuel)}{model.transmission ? ' · ' + transmissionLabel(model.transmission) : ''}
        </p>
        <p className="text-body-strong" style={{ margin: 0 }}>{formatMoney(model.dailyRate)} / ngày</p>
        {showAvailable ? <StatusBadge tone="good" label="Còn xe trống" /> : null}
      </div>
    </Link>
  );
}
