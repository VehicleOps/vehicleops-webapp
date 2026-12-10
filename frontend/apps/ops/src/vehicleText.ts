import type { VehicleRef } from './types';

/** "51A-123.45 · Toyota Vios"; khi máy chủ chưa trả biển số thì đành hiện mã xe. */
export function vehicleText(v: VehicleRef & { vehicleId?: string | null }): string {
  if (v.vehiclePlate) return v.modelName ? `${v.vehiclePlate} · ${v.modelName}` : v.vehiclePlate;
  return v.vehicleId ? `Xe ${v.vehicleId}` : 'Chưa gán xe';
}
