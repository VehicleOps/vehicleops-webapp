import type { Tx } from '../../platform/database';

// Một xe có thể có nhiều lịch không trùng nhau. Chỉ lần V02 gần nhất xác định đơn đang giữ xe.
// So sánh kiểu uuid trong SQL để không phụ thuộc chữ hoa, chữ thường của chuỗi mã.
export async function reservedForOrder(tx: Tx, vehicleId: string, orderId: string): Promise<boolean> {
  const [reservation] = await tx.$queryRaw<{ matches: boolean | null }[]>`
    SELECT (payload->>'rentalOrderId')::uuid = ${orderId}::uuid AS matches FROM audit_event
    WHERE entity_type = 'Vehicle' AND entity_id = ${vehicleId}
      AND action = 'RESERVE' AND payload->>'transition' = 'V02'
    ORDER BY entity_version DESC NULLS LAST LIMIT 1`;
  return reservation?.matches === true;
}
