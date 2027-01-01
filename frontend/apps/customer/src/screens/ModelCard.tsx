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

/** Thẻ mẫu xe: không hiện biển số hay số xe cụ thể (BR-S37). */
export function ModelCard({ model, to, showAvailable = false }: ModelCardProps) {
  return (
    <Link to={to} className="model-card">
      <VehiclePhoto name={model.name} type={model.type} />
      <div className="model-card__body">
        <div className="model-card__name">
          <p className="model-card__title">{model.name}</p>
          <p className="text-small text-muted" style={{ margin: 0 }}>
            <span>{vehicleTypeLabel(model.type)}</span>, {model.seats} chỗ, {fuelLabel(model.fuel).toLowerCase()}{model.transmission ? ', ' + transmissionLabel(model.transmission).toLowerCase() : ''}
          </p>
          {showAvailable ? <StatusBadge tone="good" label="Còn xe trống" /> : null}
        </div>
        <p className="model-card__price">{formatMoney(model.dailyRate)} / ngày</p>
      </div>
    </Link>
  );
}
