import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { type Page, pageWindow } from '../../platform/pagination';
import { problems, type ProblemDetail } from '../../platform/problem';
import { isVnDate, startOfNextVnDay, startOfVnDay } from '../../platform/vn-date';
import { pendingCashRefund, remainingDebt } from '../finance/pending-refund';
import { paidRental, pendingRentalRefund, rentalFeeDue } from '../finance/rental-fee';
import { OPEN_INCIDENT_STATES } from '../incident/incident.states';
import { ParametersService } from '../policy/parameters.service';
import { allowedActions, canSeeOrder } from './order-policy';
import { ORDER_SORTS, type ListOrdersQuery, type OrderView, type RentalHistoryView } from './orders.dto';
import { lateCharge, rentalCharge } from './pricing';
import { returnPeople, type ReturnPeople } from './return-people';
import { RiskService } from './risk.service';

const INCLUDE = {
  price_snapshot: true,
  deposit: { include: { payments: { where: { purpose: { in: ['DEPOSIT', 'DEBT_PAYMENT'] }, status: 'SUCCESS' }, select: { method: true, purpose: true, direction: true, status: true, amount: true } } } },
  vehicle: { select: { plate_number: true } },
  model: { select: { brand: true, model_name: true } },
  customer: { select: { account: { select: { full_name: true, phone: true } } } },
  contract: { select: { confirmed_at: true } },
  order_charges: { select: { charge_type: true, created_at: true, status: true, amount: true } },
  incidents: { where: { status: { in: [...OPEN_INCIDENT_STATES] } }, select: { id: true }, take: 1 },
  extensions: { select: { extension_amount: true } },
  service_review: { select: { rental_order_id: true } },
  inspections: { select: { id: true, inspection_type: true, status: true }, orderBy: { recorded_at: 'asc' } },
} satisfies Prisma.RentalOrderInclude;
type Row = Prisma.RentalOrderGetPayload<{ include: typeof INCLUDE }>;

const HANDED_OVER = ['IN_PROGRESS', 'OVERDUE', 'RETURNED', 'OPERATIONALLY_CLOSED', 'SETTLED'];
const SORT_COLUMNS = { createdAt: 'created_at', pickupAt: 'pickup_at', returnAt: 'return_at' } as const;

@Injectable()
export class OrdersService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly parameters: ParametersService, private readonly risk: RiskService) {}

  private async people(scope: AccessScope, rows: Row[]): Promise<(id: string) => Partial<ReturnPeople>> {
    if (scope.audience === 'customer') return () => ({});
    const found = await returnPeople(this.db, rows.filter((o) => o.actual_return_at).map((o) => o.id));
    return (id) => found.get(id) ?? { returnedByName: null, receivedByName: null };
  }

  private view(scope: AccessScope, o: Row): OrderView {
    const customer = scope.audience === 'customer';
    const showVehicle = !customer || HANDED_OVER.includes(o.status);
    const s = o.price_snapshot;
    const d = o.deposit;
    const charge = s && rentalCharge(o.return_at.getTime() - o.pickup_at.getTime(), { dailyRate: Number(s.daily_rate), hourlyRate: Number(s.hourly_rate) }, (s.policy_values as { M: number }).M);
    // Khách chỉ nhận mã biên bản đã gửi cho họ xem (C-60).
    const inspection = (type: 'PICKUP' | 'RETURN') =>
      o.inspections.filter((i) => i.inspection_type === type && i.status !== 'VOIDED' && (!customer || i.status !== 'IN_PROGRESS')).at(-1)?.id ?? null;
    return {
      id: o.id, status: o.status, version: o.version, customerId: o.customer_id, channel: o.channel, createdAt: o.created_at.toISOString(),
      vehicleModelId: o.model_id,
      vehicleId: showVehicle ? o.vehicle_id : null,
      vehicle: showVehicle && o.vehicle ? { plate: o.vehicle.plate_number, modelName: `${o.model.brand} ${o.model.model_name}` } : null,
      pickupBranchId: o.pickup_branch_id, returnBranchId: o.return_branch_id, pickupAt: o.pickup_at.toISOString(), returnAt: o.return_at.toISOString(),
      returnedAt: o.actual_return_at?.toISOString() ?? null,
      // Phí trễ suy từ giờ trả và Price Snapshot, cùng công thức đã ghi khoản phí.
      lateFee: s && o.actual_return_at ? lateCharge(o.return_at, o.actual_return_at, (s.policy_values as { G: number }).G, { dailyRate: Number(s.daily_rate), hourlyRate: Number(s.hourly_rate) }, (s.policy_values as { M: number }).M).amount : 0, holdExpiresAt: o.hold_expires_at?.toISOString() ?? null,
      contractAccepted: Boolean(o.contract?.confirmed_at),
      extensionAmount: o.extensions.reduce((sum, x) => sum + Number(x.extension_amount), 0),
      reviewed: o.service_review !== null,
      // Lý do từ chối do ROM ghi có thể nhắc tới rủi ro, là thông tin khách không được thấy (BR-S24).
      cancelReason: customer && o.status === 'REJECTED' ? null : o.cancel_reason,
      priceSnapshot: s && {
        dailyRate: Number(s.daily_rate), hourlyRate: Number(s.hourly_rate), days: charge!.days, extraHours: charge!.extraHours,
        rentalAmount: Number(s.rental_amount), depositAmount: Number(s.deposit_amount), oneWayFee: Number(s.one_way_fee),
      },
      deposit: d && {
        id: d.id, status: d.status, amount: Number(d.required_amount), holdbackAmount: Number(d.holdback_amount), deductedAmount: Number(d.deducted_amount),
        debtAmount: remainingDebt(d, d.payments), refundAmount: Number(d.refunded_amount), holdbackUntil: d.holdback_until?.toISOString() ?? null,
        awaitingIncident: d.status === 'HOLDBACK' && o.incidents.length > 0,
      },
      rentalFeeDue: rentalFeeDue(o),
      pendingRentalRefund: pendingRentalRefund(o.order_charges, o.actual_pickup_at),
      pendingCashRefund: d ? pendingCashRefund(d, d.payments.find((p) => p.purpose === 'DEPOSIT' && p.direction === 'IN')?.method) : 0,
      pickupInspectionId: inspection('PICKUP'), returnInspectionId: inspection('RETURN'),
      // Khách đã trả tiền thuê phải hủy tại quầy (D-45).
      allowedActions: allowedActions(scope, o, this.clock.now()).filter((a) => !(a === 'cancel' && customer && paidRental(o.order_charges, o.actual_pickup_at))),
      ...(!customer && { customerName: o.customer.account.full_name }),
      ...((scope.activeRole === 'NVVH' || scope.activeRole === 'ROM') && { customerPhone: o.customer.account.phone }),
    };
  }

  private where(scope: AccessScope, query: ListOrdersQuery): Prisma.RentalOrderWhereInput {
    const errors: ProblemDetail[] = [];
    for (const field of ['from', 'to'] as const) if (query[field] !== undefined && !isVnDate(query[field])) errors.push({ field, code: 'INVALID_DATE' });
    if (errors.length === 0 && query.from && query.to && query.to < query.from) errors.push({ field: 'to', code: 'BEFORE_FROM' });
    if (query.sort && !(ORDER_SORTS as readonly string[]).includes(query.sort)) errors.push({ field: 'sort', code: 'INVALID_VALUE' });
    if (errors.length > 0) throw problems.validation(errors);
    if (query.branchId && scope.audience === 'internal' && !canAccessBranch(scope, query.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');

    const and: Prisma.RentalOrderWhereInput[] = [];
    if (scope.audience === 'customer') and.push({ customer_id: scope.customerId! });
    else {
      const scoped = branchFilter(scope);
      if (scoped) and.push({ OR: [{ pickup_branch_id: scoped }, { return_branch_id: scoped }] });
    }
    if (query.status) and.push({ status: { in: query.status.split(',').map((s) => s.trim()).filter(Boolean) } });
    if (query.branchId) and.push({ OR: [{ pickup_branch_id: query.branchId }, { return_branch_id: query.branchId }] });
    if (query.customerId) and.push({ customer_id: query.customerId });
    if (query.from) and.push({ pickup_at: { gte: startOfVnDay(query.from) } });
    if (query.to) and.push({ pickup_at: { lt: startOfNextVnDay(query.to) } });
    const q = query.q?.trim();
    if (q && scope.audience === 'internal') {
      const contains = { contains: q, mode: 'insensitive' as const };
      and.push({ OR: [{ customer: { account: { OR: [{ full_name: contains }, { phone: contains }] } } }, { vehicle: { plate_number: contains } }] });
    }
    return { AND: and };
  }

  async list(scope: AccessScope, query: ListOrdersQuery): Promise<Page<OrderView>> {
    const where = this.where(scope, query);
    const { page, pageSize, skip, take } = pageWindow(query);
    const sort = query.sort ?? '-createdAt';
    const column = SORT_COLUMNS[sort.replace('-', '') as keyof typeof SORT_COLUMNS];
    const [total, rows] = await Promise.all([
      this.db.client.rentalOrder.count({ where }),
      this.db.client.rentalOrder.findMany({ where, include: INCLUDE, orderBy: [{ [column]: sort.startsWith('-') ? 'desc' : 'asc' }, { id: 'asc' }], skip, take }),
    ]);
    const people = await this.people(scope, rows);
    return { items: rows.map((o) => ({ ...this.view(scope, o), ...people(o.id) })), meta: { total, page, pageSize } };
  }

  async get(scope: AccessScope, id: string): Promise<OrderView> {
    const row = await this.db.client.rentalOrder.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw problems.notFound('Không có đơn');
    if (!canSeeOrder(scope, row)) throw problems.forbidden('Đơn ngoài phạm vi');
    const view = { ...this.view(scope, row), ...(await this.people(scope, [row]))(row.id) };
    // Điểm rủi ro chỉ cho NVVH, ROM (BR-S24); null nghĩa là chưa đủ dữ liệu (D-35).
    if (scope.activeRole !== 'NVVH' && scope.activeRole !== 'ROM') return view;
    const score = await this.risk.score(row.customer_id);
    return { ...view, customerRisk: score === null ? null : { score, threshold: await this.parameters.current('THETA') } };
  }

  async history(scope: AccessScope, customerId: string): Promise<RentalHistoryView> {
    const customer = await this.db.client.customerAccount.findUnique({ where: { account_id: customerId }, include: { account: { select: { full_name: true } } } });
    if (!customer) throw problems.notFound('Không có khách hàng');
    const scoped = branchFilter(scope);
    const orders = await this.db.client.rentalOrder.findMany({
      where: { customer_id: customerId, ...(scoped && { OR: [{ pickup_branch_id: scoped }, { return_branch_id: scoped }] }) },
      include: { price_snapshot: { select: { rental_amount: true } }, deposit: { include: { payments: { where: { purpose: 'DEBT_PAYMENT' } } } }, _count: { select: { incidents: true } } },
      orderBy: { created_at: 'desc' },
    });
    const count = (...statuses: string[]) => orders.filter((o) => statuses.includes(o.status)).length;
    const [score, threshold] = await Promise.all([this.risk.score(customerId), this.parameters.current('THETA')]);
    return {
      customer: { id: customerId, fullName: customer.account.full_name },
      summary: {
        totalOrders: orders.length,
        completedOrders: count('RETURNED', 'OPERATIONALLY_CLOSED', 'SETTLED'),
        lateReturns: orders.filter((o) => o.actual_return_at && o.actual_return_at > o.return_at).length,
        cancelledOrders: count('CANCELLED', 'NO_SHOW'),
        incidents: orders.reduce((sum, o) => sum + o._count.incidents, 0),
        outstandingDebt: orders.reduce((sum, o) => sum + (o.deposit?.status === 'DEBT' ? remainingDebt(o.deposit, o.deposit.payments) : 0), 0),
      },
      items: orders.map((o) => ({
        rentalOrderId: o.id, status: o.status, pickupAt: o.pickup_at.toISOString(), returnAt: o.return_at.toISOString(),
        rentalAmount: o.price_snapshot ? Number(o.price_snapshot.rental_amount) : null,
      })),
      riskAssessment: { score, threshold, requiresApproval: score !== null && score > threshold, source: 'BONUS_MALUS' },
    };
  }
}
