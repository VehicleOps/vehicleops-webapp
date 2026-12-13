import type { Tx } from '../../platform/database';

const TWO_WHEEL_KM = 3000;
const CAR_KM = 5000;

// Chưa có lần bảo dưỡng nào thì tính từ km 0. Lệnh hẹn ngày cũng là quyết định của ROM.
export function periodicDue(tx: Tx, filter: { ids?: string[]; branch?: string | { in: string[] } }) {
  const branches = typeof filter.branch === 'string' ? [filter.branch] : filter.branch?.in;
  return tx.$queryRaw<{ id: string; branchId: string; plate: string; km: number; since: Date }[]>`
    SELECT v.id, v.managing_branch_id AS "branchId", v.plate_number AS plate,
      v.odometer - COALESCE(l.last_maintenance_odo, 0) AS km,
      COALESCE(l.last_maintenance_at, v.commissioned_at) AS since
    FROM vehicle v JOIN vehicle_model m ON m.id = v.model_id
    JOIN v_vehicle_last_maintenance l ON l.vehicle_id = v.id
    WHERE (${!filter.ids} OR v.id = ANY(${filter.ids ?? []}::uuid[]))
      AND (${!branches} OR v.managing_branch_id = ANY(${branches ?? []}::uuid[]))
      AND v.status NOT IN ('RETIRED', 'OUT_OF_SERVICE', 'MAINTENANCE')
      AND v.odometer - COALESCE(l.last_maintenance_odo, 0) >=
        CASE WHEN m.vehicle_type = 'CAR' THEN ${CAR_KM} ELSE ${TWO_WHEEL_KM} END
      AND NOT EXISTS (SELECT 1 FROM maintenance_order o WHERE o.vehicle_id = v.id
        AND o.status IN ('OPEN', 'IN_PROGRESS', 'AT_GARAGE'))`;
}
