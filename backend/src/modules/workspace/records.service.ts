import { Injectable } from '@nestjs/common';
import type { AuditEvent } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { problems } from '../../platform/problem';
import { startOfVnDay, vnDateOf } from '../../platform/vn-date';
import { isRentalCharge } from '../finance/rental-fee';
import type { CreateReviewDto, Kpi, OperationsReport, OrderTimeline, ReportQuery, ReviewComments, ReviewsReport, ReviewStat, ReviewView, TimelineItem, VehicleTimeline } from './records.dto';

const LABELS: Record<string, string> = {
  R01: 'Đơn chờ quản lý duyệt', R02: 'Đơn được xác nhận', R03: 'Quản lý xác nhận đơn', R04: 'Quản lý từ chối đơn', R05: 'Đơn bị hủy', R06: 'Khách không đến nhận',
  R07: 'Giao xe', R08: 'Gia hạn đơn', R09: 'Quá hạn trả xe', R10: 'Nhận lại xe', R11: 'Nhận lại xe trễ hạn', R12: 'Đóng vận hành', R13: 'Tất toán',
  D01: 'Tạo yêu cầu cọc', D02: 'Đã giữ cọc', D03: 'Hoàn cọc do hủy đơn', D04: 'Mất một phần cọc do hủy muộn', D05: 'Bắt đầu quyết toán cọc',
  D06: 'Khấu trừ cọc, giữ dự phòng', D07: 'Phát sinh công nợ', D08: 'Khấu trừ thêm từ cọc dự phòng', D09: 'Hoàn cọc dự phòng', D10: 'Hoàn cọc',
  D11: 'Hủy yêu cầu cọc', D12: 'Thanh toán một phần công nợ', D13: 'Công nợ tăng thêm', D14: 'Đã thanh toán đủ công nợ', D15: 'Xóa nợ',
  K01: 'Bắt đầu lập biên bản', K02: 'Gửi biên bản', K03: 'Biên bản bị phản đối, mở lại', K04: 'Khách xác nhận biên bản', K05: 'Đối chiếu biên bản', K06: 'Hủy biên bản', K07: 'Quản lý xác nhận biên bản kèm ý kiến khách',
  I01: 'Ghi nhận sự cố', I02: 'Xác minh sự cố', I03: 'Hệ thống đề xuất phương án', I04: 'Quản lý quyết định phương án', I05: 'Khách khiếu nại', I06: 'Quản lý giải quyết khiếu nại', I07: 'Sự cố được đóng',
  V01: 'Đưa xe vào khai thác', V02: 'Giữ xe cho đơn', V03: 'Bỏ giữ xe', V04: 'Xe được giao', V05: 'Xe được trả', V06: 'Ngưng khai thác khi đang thuê', V07: 'Chuyển vệ sinh', V08: 'Chuyển bảo dưỡng',
  V09: 'Sẵn sàng', V10: 'Chuyển bảo dưỡng', V11: 'Vào bảo dưỡng định kỳ', V12: 'Bảo dưỡng xong', V13: 'Ngưng khai thác do giấy tờ', V14: 'Khôi phục khai thác', V15: 'Thanh lý', V16: 'Thanh lý',
  M01: 'Lập lệnh bảo dưỡng', M02: 'Bắt đầu sửa', M03: 'Gửi garage', M04: 'Chuyển garage', M05: 'Hoàn tất bảo dưỡng', M06: 'Nhận xe từ garage', M07: 'Hủy lệnh bảo dưỡng', M08: 'Hủy lệnh để thanh lý',
};
const DAY = 86400_000;
const LIMIT = 500;
const NOT_REVENUE = ['PENDING_APPROVAL', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'NO_SHOW'];

// Dòng thời gian, đánh giá và báo cáo: đọc từ dữ liệu gốc và lưu vết (UC-30, UC-26).
@Injectable()
export class RecordsService {
  constructor(private readonly db: Database, private readonly clock: Clock) {}

  private async items(ids: string[], names: boolean, me: string): Promise<TimelineItem[]> {
    const events = await this.db.client.auditEvent.findMany({ where: { entity_id: { in: ids }, entity_type: { in: ['RentalOrder', 'Deposit', 'Inspection', 'Incident', 'Vehicle', 'MaintenanceOrder'] } }, orderBy: [{ occurred_at: 'asc' }, { id: 'asc' }], take: LIMIT });
    const transition = (e: AuditEvent) => (e.payload as { transition?: string } | null)?.transition;
    const shown = events.filter(transition);
    const people = names ? await this.db.client.account.findMany({ where: { id: { in: shown.flatMap((e) => e.actor_account_id ?? []) } }, select: { id: true, full_name: true } }) : [];
    const name = new Map(people.map((p) => [p.id, p.full_name]));
    return shown.map((e) => {
      const actor = !e.actor_account_id ? 'SYSTEM' : names ? e.actor_account_id : e.actor_account_id === me ? 'YOU' : 'STAFF';
      return {
        at: e.occurred_at.toISOString(), entityType: e.entity_type, entityId: e.entity_id!, transition: transition(e)!, label: LABELS[transition(e)!] ?? null,
        from: e.from_state, to: e.to_state, actor,
        // Khách không thấy tên nhân viên.
        ...(names && { actorName: e.actor_account_id ? (name.get(e.actor_account_id) ?? null) : 'Hệ thống' }),
      };
    });
  }

  async orderTimeline(scope: AccessScope, orderId: string): Promise<OrderTimeline> {
    const order = await this.db.client.rentalOrder.findUnique({
      where: { id: orderId },
      select: { customer_id: true, pickup_branch_id: true, return_branch_id: true, deposit: { select: { id: true } }, inspections: { select: { id: true } }, incidents: { select: { id: true } } },
    });
    if (!order) throw problems.notFound('Không có đơn');
    const customer = scope.audience === 'customer';
    const own = customer ? order.customer_id === scope.customerId : canAccessBranch(scope, order.pickup_branch_id) || canAccessBranch(scope, order.return_branch_id);
    if (!own) throw problems.forbidden('Đơn ngoài phạm vi');
    const ids = [orderId, ...(order.deposit ? [order.deposit.id] : []), ...order.inspections.map((i) => i.id), ...order.incidents.map((i) => i.id)];
    return { rentalOrderId: orderId, items: await this.items(ids, !customer, scope.accountId) };
  }

  async vehicleTimeline(scope: AccessScope, vehicleId: string): Promise<VehicleTimeline> {
    const vehicle = await this.db.client.vehicle.findUnique({ where: { id: vehicleId }, select: { managing_branch_id: true, incidents: { select: { id: true } }, maintenance_orders: { select: { id: true } } } });
    if (!vehicle) throw problems.notFound('Không có phương tiện');
    if (!canAccessBranch(scope, vehicle.managing_branch_id)) throw problems.forbidden('Phương tiện thuộc chi nhánh khác');
    const ids = [vehicleId, ...vehicle.incidents.map((i) => i.id), ...vehicle.maintenance_orders.map((m) => m.id)];
    return { vehicleId, items: await this.items(ids, true, scope.accountId) };
  }

  async review(scope: AccessScope, orderId: string, dto: CreateReviewDto): Promise<ReviewView> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [orderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: orderId }, include: { service_review: { select: { id: true } } } });
      if (!order) throw problems.notFound('Không có đơn');
      if (order.customer_id !== scope.customerId) throw problems.forbidden('Đơn ngoài phạm vi');
      if (!['OPERATIONALLY_CLOSED', 'SETTLED'].includes(order.status)) throw problems.guardFailed('Chỉ đánh giá khi đơn đã đóng vận hành', [{ code: 'ORDER_NOT_RETURNED', target: 'rentalOrder' }]);
      if (order.service_review) throw problems.conflict('ALREADY_REVIEWED', 'Đơn đã được đánh giá');
      const comments = Object.fromEntries(Object.entries(dto.comments ?? {}).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, (v as string).trim()]));
      const created = await tx.serviceReview.create({ data: {
        rental_order_id: orderId, overall_rating: dto.ratings?.overall ?? dto.rating, vehicle_rating: dto.ratings?.vehicle ?? null, staff_rating: dto.ratings?.staff ?? null,
        // ERD chỉ có một cột nhận xét: lưu ba ý dạng JSON.
        comment: Object.keys(comments).length ? JSON.stringify(comments) : null, created_at: this.clock.now(),
      } });
      await tx.rentalOrder.update({ where: { id: orderId }, data: { version: { increment: 1 } } });
      return { id: created.id, rentalOrderId: orderId, rating: created.overall_rating, createdAt: created.created_at.toISOString() };
    });
  }

  private period(scope: AccessScope, query: ReportQuery) {
    if (query.branchId && !canAccessBranch(scope, query.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const to = query.to ? new Date(query.to) : this.clock.now();
    const from = query.from ? new Date(query.from) : new Date(to.getTime() - 7 * DAY);
    if (to <= from) throw problems.validation([{ field: 'to', code: 'BEFORE_FROM' }]);
    if (to.getTime() - from.getTime() > 366 * DAY) throw problems.validation([{ field: 'from', code: 'OUT_OF_RANGE' }]);
    return { from, to, branch: query.branchId ? [query.branchId] : scope.allBranches ? null : scope.branchIds };
  }

  private async facts(branch: string[] | null, from: Date, to: Date) {
    const inBranch = branch && { in: branch };
    const window = { gte: from, lt: to };
    const [orders, incidents, rented, vehicles] = await Promise.all([
      this.db.client.rentalOrder.findMany({
        where: { created_at: window, ...(inBranch && { pickup_branch_id: inBranch }) },
        select: { status: true, created_at: true, return_at: true, actual_pickup_at: true, actual_return_at: true, price_snapshot: { select: { rental_amount: true, one_way_fee: true } }, order_charges: { select: { charge_type: true, amount: true, created_at: true } } },
      }),
      this.db.client.incident.findMany({ where: { recorded_at: window, ...(inBranch && { branch_id: inBranch }) }, select: { recorded_at: true } }),
      this.db.client.rentalOrder.findMany({ where: { actual_pickup_at: { lt: to }, OR: [{ actual_return_at: null }, { actual_return_at: { gt: from } }], ...(inBranch && { pickup_branch_id: inBranch }) }, select: { actual_pickup_at: true, actual_return_at: true } }),
      this.db.client.vehicle.count({ where: { status: { not: 'RETIRED' }, ...(inBranch && { managing_branch_id: inBranch }) } }),
    ]);
    return { orders, incidents, rented, vehicles };
  }

  // Doanh thu: tiền thuê đã chốt của đơn đã giao, cộng phí gia hạn và phí trễ; không tính cọc, đền bù (Q-09).
  private kpis(data: Awaited<ReturnType<RecordsService['facts']>>, from: Date, to: Date): Record<string, number | null> {
    const revenueOf = (o: (typeof data.orders)[number]) => (NOT_REVENUE.includes(o.status) || !o.price_snapshot ? 0
      : Number(o.price_snapshot.rental_amount) + Number(o.price_snapshot.one_way_fee)
        + o.order_charges.filter((c) => c.charge_type === 'EXTENSION' || (c.charge_type === 'OTHER' && !isRentalCharge(c, o.actual_pickup_at))).reduce((s, c) => s + Number(c.amount), 0));
    const now = this.clock.now();
    const durations = data.orders.filter((o) => o.actual_pickup_at && o.actual_return_at).map((o) => (o.actual_return_at!.getTime() - o.actual_pickup_at!.getTime()) / 3600_000);
    const end = Math.min(to.getTime(), now.getTime());
    const rentedMs = data.rented.reduce((s, o) => s + Math.max(0, Math.min(end, o.actual_return_at?.getTime() ?? end) - Math.max(from.getTime(), o.actual_pickup_at!.getTime())), 0);
    const span = end - from.getTime();
    return {
      revenue: data.orders.reduce((s, o) => s + revenueOf(o), 0),
      orders: data.orders.length,
      utilizationRate: data.vehicles && span > 0 ? Math.min(1, Number((rentedMs / (span * data.vehicles)).toFixed(3))) : 0,
      averageRentalHours: durations.length ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1)) : null,
      incidents: data.incidents.length,
      overdueOrders: data.orders.filter((o) => o.status === 'OVERDUE' || (o.actual_return_at !== null && o.actual_return_at > o.return_at)).length,
      cancelledOrders: data.orders.filter((o) => ['CANCELLED', 'NO_SHOW', 'REJECTED'].includes(o.status)).length,
    };
  }

  async operations(scope: AccessScope, query: ReportQuery): Promise<OperationsReport> {
    const { from, to, branch } = this.period(scope, query);
    const data = await this.facts(branch, from, to);
    const current = this.kpis(data, from, to);
    const before = new Date(from.getTime() - (to.getTime() - from.getTime()));
    const previous = (query.compareTo ?? query.compare) === 'previous' ? this.kpis(await this.facts(branch, before, from), before, from) : null;
    const kpis: Record<string, Kpi> = Object.fromEntries(Object.entries(current).map(([key, value]) => {
      const last = previous?.[key] ?? null;
      const change = value !== null && last !== null && last !== 0 ? Number((((value - last) / last) * 100).toFixed(1)) : null;
      return [key, { value, previous: last, changePercent: change }];
    }));
    const days = new Map<string, { date: string; revenue: number; orders: number; incidents: number }>();
    // Kỳ 168 giờ có thể phủ hai ngày lẻ ở hai đầu. Chỉ làm tròn nhãn, giữ nguyên khoảng truy vấn.
    for (let t = startOfVnDay(vnDateOf(from)).getTime(); t < to.getTime(); t += DAY) {
      const date = vnDateOf(new Date(t));
      days.set(date, { date, revenue: 0, orders: 0, incidents: 0 });
    }
    for (const order of data.orders) {
      const day = days.get(vnDateOf(order.created_at));
      if (!day) continue;
      day.orders += 1;
      day.revenue += this.kpis({ ...data, orders: [order], rented: [] }, from, to).revenue!;
    }
    for (const incident of data.incidents) {
      const day = days.get(vnDateOf(incident.recorded_at));
      if (day) day.incidents += 1;
    }
    return { from: from.toISOString(), to: to.toISOString(), branchIds: branch ?? [], empty: data.orders.length === 0 && data.incidents.length === 0, kpis, series: [...days.values()] };
  }

  private async reviews(branch: string[] | null, from: Date, to: Date) {
    return this.db.client.serviceReview.findMany({
      where: { created_at: { gte: from, lt: to }, ...(branch && { rental_order: { return_branch_id: { in: branch } } }) },
      include: { rental_order: { select: { return_branch_id: true } } }, orderBy: { created_at: 'desc' },
    });
  }

  private stat(list: { overall_rating: number }[]): ReviewStat {
    return {
      count: list.length,
      average: list.length ? Number((list.reduce((s, x) => s + x.overall_rating, 0) / list.length).toFixed(2)) : null,
      distribution: [1, 2, 3, 4, 5].map((rating) => ({ rating, count: list.filter((x) => x.overall_rating === rating).length })),
    };
  }

  async serviceReviews(scope: AccessScope, query: ReportQuery): Promise<ReviewsReport> {
    const { from, to, branch } = this.period(scope, query);
    const [current, previous] = await Promise.all([this.reviews(branch, from, to), this.reviews(branch, new Date(from.getTime() - (to.getTime() - from.getTime())), from)]);
    return {
      from: from.toISOString(), to: to.toISOString(), branchIds: branch ?? [], current: this.stat(current), previous: this.stat(previous),
      recentComments: current.filter((r) => r.comment).slice(0, 10).map((r) => ({ rating: r.overall_rating, comments: JSON.parse(r.comment!) as ReviewComments, at: r.created_at.toISOString(), branchId: r.rental_order.return_branch_id })),
    };
  }
}
