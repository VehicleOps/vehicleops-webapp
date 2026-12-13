import { Injectable } from '@nestjs/common';
import type { RentalOrder, ReservationRequest } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { ProblemError, problems } from '../../platform/problem';
import { QUEUES, QueueService } from '../../platform/queue';
import { vnDateOf } from '../../platform/vn-date';
import { rentalCharge } from './pricing';
import type { ExtensionQuoteView, ReservationAccepted } from './rental.dto';
import { RESERVATION_JOB, type ReservationJob } from './reservation.job';

interface Terms {
  M: number;
  G: number;
  BUFFER_MINUTES: number;
}

// R08: gia hạn giữ nguyên giá đã chốt (FR-32).
@Injectable()
export class ExtensionService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService, private readonly queue: QueueService) {}

  private async order(tx: Tx, scope: AccessScope, orderId: string): Promise<RentalOrder> {
    const order = await tx.rentalOrder.findUnique({ where: { id: orderId } });
    if (!order) throw problems.notFound('Không có đơn');
    const own = scope.audience === 'customer' ? order.customer_id === scope.customerId : canAccessBranch(scope, order.pickup_branch_id) || canAccessBranch(scope, order.return_branch_id);
    if (!own) throw problems.forbidden('Đơn ngoài phạm vi');
    return order;
  }

  private async plan(tx: Tx, order: RentalOrder, value: string) {
    const newReturn = new Date(value);
    if (Number.isNaN(newReturn.getTime())) throw problems.validation([{ field: 'returnAt', code: 'INVALID_DATE' }]);
    const snapshot = await tx.priceSnapshot.findUnique({ where: { rental_order_id: order.id } });
    const terms = snapshot?.policy_values as unknown as Terms | undefined;
    const late = terms !== undefined && this.clock.now().getTime() > order.return_at.getTime() + terms.G * 60_000;
    if (order.status === 'OVERDUE' || (order.status === 'IN_PROGRESS' && late)) {
      throw problems.guardFailed('Đơn đã quá hạn, không gia hạn trực tuyến', [{ code: 'ORDER_OVERDUE', target: 'rentalOrder' }]);
    }
    if (order.status !== 'IN_PROGRESS' || !snapshot || !terms) throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "extend" từ ${order.status}`);
    if (newReturn <= order.return_at) throw problems.validation([{ field: 'returnAt', code: 'BEFORE_CURRENT_RETURN' }]);

    const rates = { dailyRate: Number(snapshot.daily_rate), hourlyRate: Number(snapshot.hourly_rate) };
    const priced = (end: Date) => rentalCharge(end.getTime() - order.pickup_at.getTime(), rates, terms.M);
    const before = priced(order.return_at);
    const after = priced(newReturn);
    const extraHours = Math.max(0, Math.ceil((newReturn.getTime() - order.return_at.getTime()) / 3600_000));
    return {
      newReturn, terms, rates,
      amount: Math.max(0, after.amount - before.amount),
      extraDays: Math.floor(extraHours / 24), extraHours: extraHours % 24,
      newRentalAmount: after.amount,
    };
  }

  async quote(scope: AccessScope, orderId: string, returnAt: string): Promise<ExtensionQuoteView> {
    const order = await this.order(this.db.client, scope, orderId);
    const p = await this.plan(this.db.client, order, returnAt);
    return {
      rentalOrderId: order.id, currentReturnAt: order.return_at.toISOString(), newReturnAt: p.newReturn.toISOString(),
      extraDays: p.extraDays, extraHours: p.extraHours, dailyRate: p.rates.dailyRate, hourlyRate: p.rates.hourlyRate, extensionAmount: p.amount, newRentalAmount: p.newRentalAmount,
    };
  }

  // Đi qua cùng hàng đợi với tạo đơn để không tranh lịch xe (BR-S35).
  async submit(scope: AccessScope, orderId: string, returnAt: string): Promise<ReservationAccepted> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [orderId]);
      const order = await this.order(tx, scope, orderId);
      const p = await this.plan(tx, order, returnAt);
      if (await tx.reservationRequest.count({ where: { kind: 'EXTEND', target_order_id: orderId, status: 'QUEUED' } })) {
        throw problems.conflict('INVALID_TRANSITION', 'Đơn đang có yêu cầu gia hạn chờ xử lý');
      }
      const request = await tx.reservationRequest.create({
        data: {
          kind: 'EXTEND', target_order_id: orderId, created_by_account_id: scope.accountId, customer_id: order.customer_id, model_id: order.model_id,
          pickup_branch_id: order.pickup_branch_id, return_branch_id: order.return_branch_id, pickup_at: order.pickup_at, return_at: p.newReturn, created_at: this.clock.now(),
        },
      });
      await this.queue.send(QUEUES.reservation, { requestId: request.id } satisfies ReservationJob, { ...RESERVATION_JOB, singletonKey: request.model_id });
      return { requestId: request.id, status: request.status };
    });
  }

  private async nextStart(tx: Tx, order: RentalOrder): Promise<Date | null> {
    const next = await tx.vehicleScheduleHold.findFirst({
      where: { vehicle_id: order.vehicle_id!, is_active: true, OR: [{ rental_order_id: null }, { rental_order_id: { not: order.id } }], start_at: { gte: order.pickup_at } },
      orderBy: { start_at: 'asc' }, select: { start_at: true },
    });
    return next?.start_at ?? null;
  }

  // Giờ trả muộn nhất còn chừa khoảng đệm trước lịch kế tiếp.
  async maxReturnAt(orderId: string): Promise<Date | null> {
    const order = await this.db.client.rentalOrder.findUniqueOrThrow({ where: { id: orderId } });
    const snapshot = await this.db.client.priceSnapshot.findUnique({ where: { rental_order_id: orderId } });
    const next = order.vehicle_id && snapshot ? await this.nextStart(this.db.client, order) : null;
    if (!next || !snapshot) return null;
    const max = new Date(next.getTime() - (snapshot.policy_values as unknown as Terms).BUFFER_MINUTES * 60_000);
    return max > order.return_at ? max : null;
  }

  // Trong giao dịch đã giữ dòng yêu cầu. Trả mã từ chối, hoặc null khi đã gia hạn.
  async apply(tx: Tx, request: ReservationRequest): Promise<string | null> {
    const orderId = request.target_order_id!;
    await this.db.lock('rental_order', [orderId]);
    const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id: orderId } });
    if (order.status !== 'IN_PROGRESS' || !order.vehicle_id || request.return_at <= order.return_at) return 'ORDER_NOT_EXTENDABLE';
    await this.db.lock('vehicle', [order.vehicle_id]);
    // Đơn có thể đã quá hạn trong lúc yêu cầu chờ.
    const p = await this.plan(tx, order, request.return_at.toISOString()).catch((e: unknown) => {
      if (e instanceof ProblemError) return null;
      throw e;
    });
    if (!p) return 'ORDER_NOT_EXTENDABLE';
    const end = new Date(p.newReturn.getTime() + p.terms.BUFFER_MINUTES * 60_000);
    const next = await this.nextStart(tx, order);
    if (next && next < end) return 'SCHEDULE_CONFLICT';
    const [docs] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT fn_vehicle_docs_valid(${order.vehicle_id}::uuid, ${vnDateOf(p.newReturn)}::date) AS ok`;
    if (!docs!.ok) return 'VEHICLE_DOCUMENT_EXPIRES';

    const contract = await tx.rentalContract.findFirstOrThrow({ where: { rental_order_id: orderId }, select: { id: true } });
    // Trigger của nhóm cập nhật giờ trả của đơn; lịch giữ có khoảng đệm thì ứng dụng tự kéo.
    const extension = await tx.rentalExtension.create({
      data: { rental_order_id: orderId, contract_id: contract.id, old_return_at: order.return_at, new_return_at: p.newReturn, extension_amount: p.amount, created_at: this.clock.now() },
    });
    await tx.vehicleScheduleHold.updateMany({ where: { rental_order_id: orderId, is_active: true }, data: { end_at: end } });
    if (p.amount > 0) await tx.orderCharge.create({ data: { rental_order_id: orderId, extension_id: extension.id, charge_type: 'EXTENSION', amount: p.amount, status: 'PENDING', created_at: this.clock.now() } });
    const updated = await tx.rentalOrder.update({ where: { id: orderId }, data: { version: { increment: 1 } } });
    await this.audit.record({ action: 'EXTEND', entityType: 'RentalOrder', entityId: orderId, entityVersion: updated.version, fromState: order.status, toState: updated.status, branchId: order.return_branch_id, actorId: request.created_by_account_id, payload: { transition: 'R08', oldReturnAt: order.return_at.toISOString(), newReturnAt: p.newReturn.toISOString(), amount: p.amount } });
    await tx.notification.create({ data: { recipient_account_id: order.customer_id, notif_type: 'ORDER_EXTENDED', channel: 'IN_APP', ref_type: 'RentalOrder', ref_id: orderId, sent_at: this.clock.now(), content: `Đơn đã được gia hạn, phí thêm ${p.amount.toLocaleString('vi-VN')} đ.` } });
    return null;
  }
}
