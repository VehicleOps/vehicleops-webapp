import type { Tx } from '../../platform/database';

const TWO_WHEEL_KM = 3000;
const CAR_KM = 5000;

// [PROPOSED] D-54: mốc là lệnh định kỳ hoàn tất gần nhất (không gắn sự cố, kiểm tra sẵn sàng, không mở từ V08).
// Chưa có thì lấy số km lúc V01, rồi lúc tạo xe; không có lưu vết thì tính từ số km hiện tại. Lệnh đang mở ẩn cờ.
export function periodicDue(tx: Tx, filter: { ids?: string[]; branch?: string | { in: string[] } }) {
  const branches = typeof filter.branch === 'string' ? [filter.branch] : filter.branch?.in;
  return tx.$queryRaw<{ id: string; branchId: string; plate: string; km: number; since: Date }[]>`
    SELECT v.id, v.managing_branch_id AS "branchId", v.plate_number AS plate,
      v.odometer - b.odo AS km, COALESCE(l.completed_at, v.commissioned_at) AS since
    FROM vehicle v JOIN vehicle_model m ON m.id = v.model_id
    LEFT JOIN LATERAL (SELECT o.completed_at, o.completed_odometer FROM maintenance_order o
      WHERE o.vehicle_id = v.id AND o.status = 'COMPLETED' AND o.incident_id IS NULL AND o.readiness_check_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM audit_event r WHERE r.entity_type = 'MaintenanceOrder' AND r.entity_id = o.id::text
          AND r.action = 'OPEN' AND r.payload->>'repair' = 'true')
      ORDER BY o.completed_at DESC LIMIT 1) l ON true
    CROSS JOIN LATERAL (SELECT COALESCE(l.completed_odometer,
      (SELECT (a.payload->>'odometer')::int FROM audit_event a WHERE a.entity_type = 'Vehicle' AND a.entity_id = v.id::text
        AND a.action IN ('ACTIVATE', 'CREATE') AND a.payload->>'odometer' IS NOT NULL ORDER BY a.action LIMIT 1),
      v.odometer) AS odo) b
    WHERE (${!filter.ids} OR v.id = ANY(${filter.ids ?? []}::uuid[]))
      AND (${!branches} OR v.managing_branch_id = ANY(${branches ?? []}::uuid[]))
      AND v.status NOT IN ('RETIRED', 'OUT_OF_SERVICE', 'MAINTENANCE')
      AND v.odometer - b.odo >=
        CASE WHEN m.vehicle_type = 'CAR' THEN ${CAR_KM} ELSE ${TWO_WHEEL_KM} END
      AND NOT EXISTS (SELECT 1 FROM maintenance_order o WHERE o.vehicle_id = v.id
        AND o.status IN ('OPEN', 'IN_PROGRESS', 'AT_GARAGE'))`;
}
