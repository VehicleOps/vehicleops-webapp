import { vehicleText } from './vehicleText';
import type { VehicleRef } from './types';

type Ref = VehicleRef & { vehicleId?: string | null };

/** Ô biển số đầu dòng việc. Viền đứt "Chưa gán xe" chỉ khi dữ liệu thật sự không có xe. */
export function PlateCell({ vehicle }: { vehicle: Ref }) {
  if (vehicle.vehiclePlate) return <span className="work-row__plate"><span className="plate" aria-hidden="true">{vehicle.vehiclePlate}</span></span>;
  return <span className="work-row__plate">{vehicle.vehicleId ? null : <span className="plate plate--none">Chưa gán xe</span>}</span>;
}

/** Dòng mô tả xe: biển số đã nằm ở ô bên trái nên chỉ hiện mẫu xe, trình đọc màn hình vẫn đọc đủ. */
export function VehicleLine({ vehicle, suffix = '', className }: { vehicle: Ref; suffix?: string; className: string }) {
  if (!vehicle.vehiclePlate) {
    const text = vehicle.vehicleId ? `${vehicleText(vehicle)}${suffix}` : suffix.replace(/^ · /, '');
    return text ? <span className={className}>{text}</span> : null;
  }
  return (
    <>
      <span className="sr-only">{vehicleText(vehicle)}{suffix}</span>
      <span className={className} aria-hidden="true">{[vehicle.modelName, suffix.replace(/^ · /, '')].filter(Boolean).join(' · ')}</span>
    </>
  );
}
