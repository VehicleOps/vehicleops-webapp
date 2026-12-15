import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { type AccessScope, branchFilter } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { vnDateOf } from '../../platform/vn-date';
import { PaymentsService } from '../finance/payments.service';
import { remainingDebt } from '../finance/pending-refund';
import { REFUND_PENDING } from '../finance/rental-fee';
import { IncidentService } from '../incident/incident.service';
import { MaintenanceService } from '../maintenance/maintenance.service';
import type { WorkOrderItem, WorkQueueView } from './workspace.dto';

const LIMIT = 100;
const ORDER_INCLUDE = {
  vehicle: { select: { plate_number: true } },
  model: { select: { brand: true, model_name: true } },
  customer: { select: { account: { select: { full_name: true } } } },
} satisfies Prisma.RentalOrderInclude;
type OrderRow = Prisma.RentalOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

const orderItem = (o: OrderRow): WorkOrderItem => ({
  rentalOrderId: o.id, vehicleId: o.vehicle_id, status: o.status, pickupAt: o.pickup_at.toISOString(), returnAt: o.return_at.toISOString(),
  vehiclePlate: o.vehicle?.plate_number ?? null, modelName: `${o.model.brand} ${o.model.model_name}`, customerName: o.customer.account.full_name,
});

// Việc trong ngày của chi nhánh được gán (TN-00, TN-01).
@Injectable()
export class WorkQueueService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly incidents: IncidentService,
    private readonly maintenance: MaintenanceService, private readonly payments: PaymentsService) {}

  private orders(where: Prisma.RentalOrderWhereInput): Promise<OrderRow[]> {
    return this.db.client.rentalOrder.findMany({ where, include: ORDER_INCLUDE, orderBy: [{ pickup_at: 'asc' }, { id: 'asc' }], take: LIMIT });
  }

  async view(scope: AccessScope): Promise<WorkQueueView> {
    const client = this.db.client;
    const branch = branchFilter(scope);
    const date = vnDateOf(this.clock.now());
    const endOfDay = new Date(`${date}T23:59:59.999+07:00`);
    const atPickup = branch && { pickup_branch_id: branch };
    const atReturn = branch && { return_branch_id: branch };

    const [pickups, returns, overdue, cashRefunds, debts, vehicles, recorded, open, actions] = await Promise.all([
      this.orders({ status: 'CONFIRMED', pickup_at: { lte: endOfDay }, ...atPickup }),
      this.orders({ OR: [{ status: 'RETURNED' }, { status: 'IN_PROGRESS', return_at: { lte: endOfDay } }], ...atReturn }),
      this.orders({ status: 'OVERDUE', ...atReturn }),
      this.payments.refunds(scope),
      client.deposit.findMany({ where: { status: 'DEBT', ...(branch && { rental_order: { return_branch_id: branch } }) }, include: { payments: true }, take: LIMIT }),
      client.vehicle.findMany({ where: { status: { in: ['CLEANING', 'RETURNED_INSPECTING'] }, ...(branch && { managing_branch_id: branch }) }, include: { model: true }, orderBy: { plate_number: 'asc' }, take: LIMIT }),
      this.incidents.list(scope, { status: 'RECORDED', pageSize: LIMIT }),
      this.maintenance.list(scope, { status: 'OPEN,IN_PROGRESS,AT_GARAGE', pageSize: LIMIT }),
      client.incidentAssignment.findMany({
        where: { staff_id: scope.accountId, status: 'ASSIGNED', incident: { status: { in: ['PROCESSED', 'DISPUTED', 'CLOSED'] } } },
        include: { incident: { include: { vehicle: { include: { model: true } } } } }, take: LIMIT,
      }),
    ]);

    // Khoản chờ hoàn: tiền cọc (tính từ cọc) và tiền thuê của đơn ROM đã hủy (D-45).
    const refundIds = [...cashRefunds.items.filter((r) => r.status === 'PENDING').map((r) => r.rentalOrderId)];
    const [refunds, settlements, people] = await Promise.all([
      this.orders({ OR: [{ id: { in: refundIds } }, { order_charges: { some: { status: REFUND_PENDING } }, ...atPickup }] }),
      this.orders({ id: { in: debts.filter((d) => remainingDebt(d, d.payments) > 0).map((d) => d.rental_order_id) } }),
      this.people(recorded.items.map((i) => i.id)),
    ]);
    const due = new Set(await this.maintenance.due(open.items.map((m) => m.vehicleId)));
    const ref = (v: { plate_number: string; model: { brand: string; model_name: string } }) => ({ vehiclePlate: v.plate_number, modelName: `${v.model.brand} ${v.model.model_name}` });

    return {
      date, branchIds: scope.branchIds,
      pickups: pickups.map(orderItem), returns: returns.map(orderItem), overdue: overdue.map(orderItem), refunds: refunds.map(orderItem), settlements: settlements.map(orderItem),
      readinessChecks: vehicles.map((v) => ({ vehicleId: v.id, status: v.status, ...ref(v) })),
      incidentsToVerify: recorded.items.map((i) => ({
        incidentId: i.id, type: i.type, verifyDeadlineAt: i.verifyDeadlineAt ?? null, createdAt: i.createdAt, description: i.description,
        vehiclePlate: i.vehiclePlate ?? null, modelName: people.get(i.id)?.modelName ?? null,
        reportedByName: people.get(i.id)?.reportedByName ?? null, customerName: people.get(i.id)?.customerName ?? null,
      })),
      // Lệnh hẹn chưa tới giờ và lệnh đã giao cho người khác không phải việc hôm nay của người gọi.
      maintenanceOrders: open.items.filter((m) => due.has(m.id) && (m.assigneeId === null || m.assigneeId === scope.accountId)).map((m) => ({
        maintenanceOrderId: m.id, status: m.status, vehicleId: m.vehicleId, assignedToMe: m.assigneeId === scope.accountId, reason: m.reason,
        createdAt: m.createdAt, createdByName: m.createdByName, vehiclePlate: m.vehiclePlate, modelName: m.modelName,
      })),
      incidentActions: actions.map((a) => ({ assignmentId: `INCIDENT:${a.incident_id}:${a.staff_id}`, incidentId: a.incident_id, description: a.incident.description, ...ref(a.incident.vehicle) })),
    };
  }

  private async people(ids: string[]) {
    const rows = await this.db.client.incident.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, recorded_by_staff_id: true, reported_by_customer_id: true,
        rental_order: { select: { customer: { select: { account: { select: { full_name: true } } } } } },
        vehicle: { select: { model: { select: { brand: true, model_name: true } } } },
      },
    });
    const reporters = await this.db.client.account.findMany({ where: { id: { in: rows.flatMap((r) => r.recorded_by_staff_id ?? r.reported_by_customer_id ?? []) } }, select: { id: true, full_name: true } });
    const names = new Map(reporters.map((a) => [a.id, a.full_name]));
    return new Map(rows.map((r) => [r.id, {
      modelName: `${r.vehicle.model.brand} ${r.vehicle.model.model_name}`,
      reportedByName: names.get(r.recorded_by_staff_id ?? r.reported_by_customer_id ?? '') ?? null,
      customerName: r.rental_order?.customer.account.full_name ?? null,
    }]));
  }
}
