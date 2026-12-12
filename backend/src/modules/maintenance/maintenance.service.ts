import { Injectable } from '@nestjs/common';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';

const OPEN_STATES = ['OPEN', 'IN_PROGRESS', 'AT_GARAGE'];

@Injectable()
export class MaintenanceService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  async openOrders(vehicleId: string): Promise<string[]> {
    return (await this.db.client.maintenanceOrder.findMany({ where: { vehicle_id: vehicleId, status: { in: OPEN_STATES } }, select: { id: true }, orderBy: { opened_at: 'asc' } })).map((o) => o.id);
  }

  // M01 trong giao dịch của V08 hoặc V10.
  async open(tx: Tx, order: { vehicleId: string; staffId: string; branchId: string; reason: string; readinessCheckId?: string }): Promise<string> {
    const now = this.clock.now();
    const created = await tx.maintenanceOrder.create({
      data: { vehicle_id: order.vehicleId, created_by_staff_id: order.staffId, readiness_check_id: order.readinessCheckId ?? null, reason: order.reason, mode: 'INTERNAL', status: 'OPEN', opened_at: now },
    });
    await this.audit.record({ action: 'OPEN', entityType: 'MaintenanceOrder', entityId: created.id, entityVersion: 1, toState: 'OPEN', branchId: order.branchId, payload: { transition: 'M01' } });
    return created.id;
  }
}
