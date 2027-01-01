import type { Database } from '../../platform/database';

export interface ReturnPeople {
  /** Người mang xe tới trả do nhân viên ghi, chỉ khi khác khách thuê. */
  returnedByName: string | null;
  /** Nhân viên nhận xe lại. */
  receivedByName: string | null;
}

// Hai tên này không có cột riêng: lấy từ lưu vết lệnh nhận lại xe. Chỉ trả cho người dùng nội bộ.
export async function returnPeople(db: Database, orderIds: string[]): Promise<Map<string, ReturnPeople>> {
  if (!orderIds.length) return new Map();
  const events = await db.client.auditEvent.findMany({
    where: { entity_type: 'RentalOrder', entity_id: { in: orderIds }, action: 'RETURN' },
    select: { entity_id: true, payload: true, actor: { select: { full_name: true } } },
  });
  return new Map(events.map((e) => [e.entity_id!, {
    returnedByName: (e.payload as { returnedByName?: string } | null)?.returnedByName ?? null,
    receivedByName: e.actor?.full_name ?? null,
  }]));
}
