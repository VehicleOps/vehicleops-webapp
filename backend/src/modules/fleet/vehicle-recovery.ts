import type { Tx } from '../../platform/database';

// Ràng buộc xác nhận thu hồi với đúng lần V06 của đơn, kể cả khi xe đã qua nhiều lượt thuê.
export async function vehicleRecovery(tx: Tx, vehicleId: string, orderId: string) {
  const [event] = await tx.$queryRaw<{ suspensionId: string; incidentId: string | null; recoveredAt: Date | null }[]>`
    SELECT v.payload->>'incidentId' AS "incidentId", v.id AS "suspensionId", (r.payload->>'recoveredAt')::timestamptz AS "recoveredAt"
    FROM audit_event v
    LEFT JOIN audit_event r ON r.entity_type = 'Vehicle' AND r.entity_id = v.entity_id
      AND r.action = 'RECOVER' AND r.payload->>'suspensionId' = v.id::text
      AND (r.payload->>'rentalOrderId')::uuid = ${orderId}::uuid
    WHERE v.entity_type = 'Vehicle' AND v.entity_id = ${vehicleId}
      AND v.payload->>'transition' = 'V06' AND (v.payload->>'rentalOrderId')::uuid = ${orderId}::uuid
    ORDER BY v.entity_version DESC LIMIT 1`;
  return event;
}
