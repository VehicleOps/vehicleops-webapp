import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { ReservationRequest } from '@prisma/client';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { QUEUES, QueueService } from '../../platform/queue';
import { ParametersService } from '../policy/parameters.service';
import { ExtensionService } from './extension.service';
import { rentalCharge } from './pricing';
import { RiskService } from './risk.service';
import type { ReservationJob } from './reservation.service';

// Tham số chốt theo đơn khi CONFIRMED (docs/backend/05 mục 10).
const SNAPSHOT_KEYS = ['H', 'FORFEIT_RATE', 'W', 'G', 'M', 'X', 'HOLDBACK_RATE', 'HOLDBACK_DAYS', 'BUFFER_MINUTES', 'ONE_WAY_FEE', 'P'] as const;

const isScheduleConflict = (error: unknown): boolean => error instanceof Error && error.message.includes('23P01');

@Injectable()
export class ReservationProcessor implements OnModuleInit {
  private readonly logger = new Logger('Reservation');

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly queue: QueueService,
    private readonly audit: AuditService,
    private readonly parameters: ParametersService,
    private readonly risk: RiskService,
    private readonly extensions: ExtensionService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.queue.work<ReservationJob>(
      QUEUES.reservation,
      async ({ requestId }, job) => {
        try {
          await this.process(requestId);
        } catch (error) {
          if (isScheduleConflict(error)) return this.reject(requestId, 'SCHEDULE_CONFLICT');
          // Tác vụ hỏng hẳn sẽ chặn mọi yêu cầu sau của cùng mẫu xe, nên lần thử cuối kết thúc bằng từ chối.
          if (job.retryCount < job.retryLimit) throw error;
          this.logger.error(`Yêu cầu ${requestId} thất bại sau ${job.retryLimit} lần thử lại: ${(error as Error).message}`);
          await this.reject(requestId, 'SYSTEM_ERROR');
        }
      },
      // Phản hồi cho khách trong 2 giây (NFR-08); các mẫu xe khác nhau chạy song song.
      { pollingIntervalSeconds: 0.5, localConcurrency: 4 },
    );
  }

  private async reject(id: string, reason: string): Promise<void> {
    await this.db.client.reservationRequest.updateMany({ where: { id, status: 'QUEUED' }, data: { status: 'REJECTED', reject_reason: reason, processed_at: this.clock.now() } });
  }

  async process(requestId: string): Promise<void> {
    const pending = await this.db.client.reservationRequest.findUnique({ where: { id: requestId } });
    if (pending?.status !== 'QUEUED') return;
    if (pending.kind === 'APPROVE') return this.approve(requestId);
    if (pending.kind === 'EXTEND') {
      return this.db.run(async (tx) => {
        const request = await this.claim(tx, requestId);
        if (!request) return;
        const refused = await this.extensions.apply(tx, request);
        if (refused) return this.reject(requestId, refused);
        await this.succeed(tx, requestId, {});
      });
    }
    // Tính rủi ro trước khi mở giao dịch giữ lịch (docs/backend/06 mục 7).
    const score = await this.risk.score(pending.customer_id);
    const needsApproval = score !== null && score > (await this.parameters.current('THETA'));

    await this.db.run(async (tx) => {
      const request = await this.claim(tx, requestId);
      if (!request) return;
      if (score !== null) {
        await tx.riskScore.create({ data: { customer_id: request.customer_id, score, method: 'BONUS_MALUS', created_at: this.clock.now() } });
      }
      const orderId = needsApproval ? await this.createPending(tx, request) : await this.createConfirmed(tx, request);
      if (!orderId) return this.reject(requestId, 'NO_VEHICLE_AVAILABLE');
      await this.succeed(tx, requestId, { rental_order_id: orderId });
    });
  }

  private async claim(tx: Tx, requestId: string): Promise<ReservationRequest | null> {
    const [request] = await tx.$queryRaw<ReservationRequest[]>`SELECT * FROM reservation_request WHERE id = ${requestId}::uuid FOR UPDATE`;
    return request?.status === 'QUEUED' ? request : null;
  }

  private async succeed(tx: Tx, requestId: string, data: { rental_order_id?: string }): Promise<void> {
    await tx.reservationRequest.update({ where: { id: requestId }, data: { status: 'SUCCEEDED', processed_at: this.clock.now(), ...data } });
  }

  private async orderData(tx: Tx, request: ReservationRequest, now: Date) {
    const staff = await tx.staffAccount.findUnique({ where: { account_id: request.created_by_account_id }, select: { account_id: true } });
    return {
      customer_id: request.customer_id, model_id: request.model_id, pickup_branch_id: request.pickup_branch_id, return_branch_id: request.return_branch_id,
      pickup_at: request.pickup_at, return_at: request.return_at, created_at: now,
      channel: staff ? 'COUNTER' : 'ONLINE', created_by_staff_id: staff?.account_id ?? null,
    };
  }

  private async record(orderId: string, request: ReservationRequest, version: number, from: string | null, to: string, transition: 'R01' | 'R02' | 'R03'): Promise<void> {
    await this.audit.record({ action: from ? 'APPROVE' : 'CREATE', entityType: 'RentalOrder', entityId: orderId, entityVersion: version, ...(from && { fromState: from }), toState: to, branchId: request.pickup_branch_id, actorId: request.created_by_account_id, payload: { transition } });
  }

  private async notifyConfirmed(tx: Tx, order: { id: string; customer_id: string; hold_expires_at: Date | null }, now: Date) {
    const deadline = order.hold_expires_at?.toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit',
      day: '2-digit', month: '2-digit', year: 'numeric',
    });
    await tx.notification.create({ data: {
      recipient_account_id: order.customer_id, channel: 'IN_APP', notif_type: 'ORDER_CONFIRMED',
      ref_type: 'RentalOrder', ref_id: order.id, sent_at: now,
      content: deadline ? `Đơn đã được xác nhận. Hạn ký hợp đồng và đặt cọc là ${deadline} (giờ Việt Nam).` : 'Đơn đã được xác nhận tại quầy.',
    } });
  }

  // R01: chờ ROM duyệt, chưa giữ lịch, chưa chốt giá, chưa tạo cọc.
  private async createPending(tx: Tx, request: ReservationRequest): Promise<string> {
    const order = await tx.rentalOrder.create({ data: { ...(await this.orderData(tx, request, this.clock.now())), status: 'PENDING_APPROVAL' } });
    await this.record(order.id, request, order.version, null, order.status, 'R01');
    return order.id;
  }

  // R02. null khi hết xe.
  private async createConfirmed(tx: Tx, request: ReservationRequest): Promise<string | null> {
    const allocation = await this.allocate(tx, request);
    if (!allocation) return null;
    const data = await this.orderData(tx, request, allocation.now);
    const order = await tx.rentalOrder.create({
      data: { ...data, status: 'CONFIRMED', vehicle_id: allocation.vehicleId, hold_expires_at: allocation.holdExpiresAt(data.channel) },
    });
    await this.reserve(tx, order.id, request, allocation);
    await this.record(order.id, request, order.version, null, order.status, 'R02');
    await this.notifyConfirmed(tx, order, allocation.now);
    return order.id;
  }

  // R03: kiểm lại khả dụng và chốt giá tại thời điểm duyệt (FR-29, BR-S27). Hết xe thì đơn giữ nguyên chờ duyệt.
  private async approve(requestId: string): Promise<void> {
    await this.db.run(async (tx) => {
      const request = await this.claim(tx, requestId);
      if (!request) return;
      const orderId = request.target_order_id!;
      await this.db.lock('rental_order', [orderId]);
      const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id: orderId } });
      if (order.status !== 'PENDING_APPROVAL') return this.reject(requestId, 'INVALID_TRANSITION');
      const allocation = await this.allocate(tx, request);
      if (!allocation) return this.reject(requestId, 'NO_VEHICLE_AVAILABLE');
      const updated = await tx.rentalOrder.update({
        where: { id: orderId },
        data: {
          status: 'CONFIRMED', vehicle_id: allocation.vehicleId, hold_expires_at: allocation.holdExpiresAt(order.channel),
          approved_by_staff_id: request.created_by_account_id, approved_at: allocation.now, version: { increment: 1 },
        },
      });
      await this.reserve(tx, orderId, request, allocation);
      await this.record(orderId, request, updated.version, order.status, updated.status, 'R03');
      await this.notifyConfirmed(tx, updated, allocation.now);
      await this.succeed(tx, requestId, {});
    });
  }

  // Chọn một xe còn trống và đọc giá, tham số đang hiệu lực; giữ dòng xe tới hết giao dịch.
  private async allocate(tx: Tx, request: ReservationRequest) {
    const now = this.clock.now();
    const values = Object.fromEntries(await Promise.all(SNAPSHOT_KEYS.map(async (k) => [k, await this.parameters.current(k, now)]))) as Record<(typeof SNAPSHOT_KEYS)[number], number>;
    const endWithBuffer = new Date(request.return_at.getTime() + values.BUFFER_MINUTES * 60_000);
    const [vehicle] = await tx.$queryRaw<{ id: string }[]>`
      SELECT v.id FROM vehicle v
       WHERE v.model_id = ${request.model_id}::uuid AND v.managing_branch_id = ${request.pickup_branch_id}::uuid
         AND v.status NOT IN ('MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED')
         AND NOT EXISTS (SELECT 1 FROM vehicle_schedule_hold h
                          WHERE h.vehicle_id = v.id AND h.is_active
                            AND tstzrange(h.start_at, h.end_at) && tstzrange(${request.pickup_at}, ${endWithBuffer}))
         AND fn_vehicle_docs_valid(v.id, ${request.return_at}::timestamptz::date)
       ORDER BY v.id LIMIT 1
       FOR UPDATE OF v SKIP LOCKED`;
    if (!vehicle) return null;

    const window = { model_id: request.model_id, effective_from: { lte: now }, OR: [{ effective_to: null }, { effective_to: { gt: now } }] };
    const [price, deposit] = await Promise.all([tx.priceList.findFirstOrThrow({ where: window }), tx.depositRate.findFirstOrThrow({ where: window })]);
    const charge = rentalCharge(request.return_at.getTime() - request.pickup_at.getTime(), { dailyRate: Number(price.daily_rate), hourlyRate: Number(price.hourly_rate) }, values.M);
    return {
      now, values, price, deposit, endWithBuffer, vehicleId: vehicle.id,
      rentalAmount: charge.amount,
      // Đơn web chỉ giữ chỗ tạm P phút chờ đặt cọc (BR-S36).
      holdExpiresAt: (channel: string) => (channel === 'ONLINE' ? new Date(now.getTime() + values.P * 60_000) : null),
    };
  }

  // Chốt Price Snapshot, giữ lịch và tạo cọc D01 cho đơn vừa CONFIRMED.
  private async reserve(tx: Tx, orderId: string, request: ReservationRequest, a: NonNullable<Awaited<ReturnType<ReservationProcessor['allocate']>>>): Promise<void> {
    await tx.priceSnapshot.create({
      data: {
        rental_order_id: orderId, price_list_id: a.price.id, deposit_rate_id: a.deposit.id,
        daily_rate: a.price.daily_rate, hourly_rate: a.price.hourly_rate, rental_amount: a.rentalAmount, deposit_amount: a.deposit.amount,
        one_way_fee: request.return_branch_id === request.pickup_branch_id ? 0 : a.values.ONE_WAY_FEE,
        policy_values: a.values, created_at: a.now,
      },
    });
    await tx.vehicleScheduleHold.create({ data: { vehicle_id: a.vehicleId, rental_order_id: orderId, start_at: request.pickup_at, end_at: a.endWithBuffer } });
    await tx.deposit.create({ data: { rental_order_id: orderId, status: 'PENDING', required_amount: a.deposit.amount } });
  }
}
