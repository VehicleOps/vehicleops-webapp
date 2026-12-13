import type { Tx } from '../../platform/database';

// D-50: bản gốc thuộc sự kiện I02, không sao chép vào đơn hay mô tả sự cố.
export async function verificationFindings(tx: Tx, incidentId: string): Promise<string> {
  const [event] = await tx.$queryRaw<{ findings: string }[]>`
    SELECT payload->>'findings' AS findings FROM audit_event
    WHERE entity_type = 'Incident' AND entity_id = ${incidentId} AND action = 'VERIFY'
      AND payload->>'transition' = 'I02' ORDER BY entity_version DESC LIMIT 1`;
  return event?.findings ?? '';
}
