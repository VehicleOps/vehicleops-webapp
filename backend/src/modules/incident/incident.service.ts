import { Injectable } from '@nestjs/common';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { OPEN_INCIDENT_STATES } from './incident.states';

// I01 ghi mức độ và ưu tiên bắt buộc trong khi chưa ai đánh giá; RP-01 và ROM đặt giá trị thật sau.
const UNASSESSED = 'UNASSESSED';

@Injectable()
export class IncidentService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  // I01 do Hệ thống khi đối chiếu biên bản (K05).
  async recordDamage(tx: Tx, damage: { rentalOrderId: string; vehicleId: string; description: string }): Promise<string> {
    const now = this.clock.now();
    // Chi nhánh là chi nhánh quản lý xe tại thời điểm ghi (trigger của nhóm, ERD-21).
    const [at] = await tx.$queryRaw<{ branch: string }[]>`SELECT fn_vehicle_branch_at(${damage.vehicleId}::uuid, ${now}) AS branch`;
    const created = await tx.incident.create({
      data: {
        branch_id: at!.branch, vehicle_id: damage.vehicleId, rental_order_id: damage.rentalOrderId, incident_type: 'DAMAGE', source: 'SYSTEM',
        severity: UNASSESSED, priority: UNASSESSED, status: 'RECORDED', description: damage.description, occurred_at: now, recorded_at: now,
      },
    });
    await this.audit.record({ action: 'RECORD', entityType: 'Incident', entityId: created.id, entityVersion: 1, toState: 'RECORDED', branchId: at!.branch, actorId: null, payload: { transition: 'I01' } });
    return created.id;
  }

  // D06, D09 (D-43): còn sự cố chưa xử lý xong thì giữ cọc.
  async hasOpen(rentalOrderId: string): Promise<boolean> {
    return (await this.db.client.incident.count({ where: { rental_order_id: rentalOrderId, status: { in: [...OPEN_INCIDENT_STATES] } } })) > 0;
  }
}
