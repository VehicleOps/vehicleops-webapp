import { Injectable } from '@nestjs/common';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { QUEUES, QueueService } from '../../platform/queue';
import { ConsentsService } from '../identity/consents.service';
import { AvailabilityService } from './availability.service';
import { ExtensionService } from './extension.service';
import { QuoteService } from './quote.service';
import { RESERVATION_JOB, type ReservationJob } from './reservation.job';
import type { CreateOrderDto, ReservationAccepted, ReservationView } from './rental.dto';

export { RESERVATION_JOB, type ReservationJob };

@Injectable()
export class ReservationService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly queue: QueueService,
    private readonly quotes: QuoteService,
    private readonly consents: ConsentsService,
    private readonly availability: AvailabilityService,
    private readonly extensions: ExtensionService,
  ) {}

  async submit(scope: AccessScope, dto: CreateOrderDto): Promise<ReservationAccepted> {
    const byStaff = scope.audience === 'internal';
    if (byStaff && !dto.customerId) throw problems.validation([{ field: 'customerId', code: 'REQUIRED' }]);
    const customerId = byStaff ? dto.customerId! : scope.customerId!;
    const customer = await this.db.client.customerAccount.findUnique({ where: { account_id: customerId }, include: { account: { select: { status: true } } } });
    if (!customer || customer.account.status !== 'ACTIVE') throw problems.validation([{ field: 'customerId', code: 'INVALID_VALUE' }]);

    // Kiểm cùng điều kiện với báo giá (chi nhánh, mẫu xe, giá, thời gian) để yêu cầu sai bị từ chối ngay.
    const quote = await this.quotes.quote(scope, dto);
    if (dto.priceListVersion !== undefined && dto.priceListVersion !== quote.priceListVersion) {
      throw problems.guardFailed('Giá hoặc mức cọc đã thay đổi, hãy xem lại', [{ code: 'PRICE_CHANGED', target: 'priceListVersion' }]);
    }
    const consent = await this.consents.list(customerId);
    if (consent.items.some((c) => c.required && !c.accepted)) {
      throw problems.guardFailed('Khách chưa đồng ý xử lý dữ liệu bắt buộc', [{ code: 'CONSENT_REQUIRED', target: 'consents' }]);
    }

    return this.db.run(async (tx) => {
      const request = await tx.reservationRequest.create({
        data: {
          kind: 'CREATE', created_by_account_id: scope.accountId, customer_id: customerId, model_id: quote.vehicleModelId,
          pickup_branch_id: quote.pickupBranchId, return_branch_id: quote.returnBranchId,
          pickup_at: new Date(quote.pickupAt), return_at: new Date(quote.returnAt), created_at: this.clock.now(),
        },
      });
      // Cùng giao dịch: có yêu cầu thì có tác vụ.
      await this.queue.send(QUEUES.reservation, { requestId: request.id } satisfies ReservationJob, { ...RESERVATION_JOB, singletonKey: request.model_id });
      return { requestId: request.id, status: request.status };
    });
  }

  // R03 đi qua cùng hàng đợi với tạo đơn để hai yêu cầu cùng mẫu xe không tranh một xe (BR-S35).
  async submitApproval(scope: AccessScope, orderId: string, ifMatch: string | undefined): Promise<ReservationAccepted> {
    return this.db.run(async (tx) => {
      await this.db.lock('rental_order', [orderId]);
      const order = await tx.rentalOrder.findUnique({ where: { id: orderId } });
      if (!order) throw problems.notFound('Không có đơn');
      if (!canAccessBranch(scope, order.pickup_branch_id)) throw problems.forbidden('Đơn thuộc chi nhánh khác');
      assertIfMatch(ifMatch, order.version);
      if (order.status !== 'PENDING_APPROVAL') throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "approve" từ ${order.status}`);
      if (order.return_at <= this.clock.now()) throw problems.guardFailed('Thời gian thuê đã qua, hãy từ chối đơn', [{ code: 'IN_PAST', target: 'returnAt' }]);
      const request = await tx.reservationRequest.create({
        data: {
          kind: 'APPROVE', target_order_id: orderId, created_by_account_id: scope.accountId, customer_id: order.customer_id, model_id: order.model_id,
          pickup_branch_id: order.pickup_branch_id, return_branch_id: order.return_branch_id, pickup_at: order.pickup_at, return_at: order.return_at, created_at: this.clock.now(),
        },
      });
      await this.queue.send(QUEUES.reservation, { requestId: request.id } satisfies ReservationJob, { ...RESERVATION_JOB, singletonKey: request.model_id });
      return { requestId: request.id, status: request.status };
    });
  }

  async get(scope: AccessScope, id: string): Promise<ReservationView> {
    const request = await this.db.client.reservationRequest.findUnique({ where: { id }, include: { rental_order: { select: { status: true } }, target_order: { select: { status: true } } } });
    if (!request) throw problems.notFound('Không có yêu cầu');
    const own = request.created_by_account_id === scope.accountId || request.customer_id === scope.customerId;
    const staff = scope.audience === 'internal' && (scope.activeRole === 'ROM' || scope.activeRole === 'NVVH') && canAccessBranch(scope, request.pickup_branch_id);
    if (!own && !staff) throw problems.forbidden('Không có quyền xem yêu cầu này');
    const suggestions = request.reject_reason === 'NO_VEHICLE_AVAILABLE'
      ? await this.availability.suggestions(request.model_id, request.pickup_branch_id, { start: request.pickup_at, end: request.return_at })
      : undefined;
    const order = request.rental_order ?? request.target_order;
    const orderId = request.rental_order_id ?? request.target_order_id;
    const extending = request.kind === 'EXTEND';
    const done = extending && request.status === 'SUCCEEDED'
      ? await this.db.client.rentalExtension.findFirst({ where: { rental_order_id: request.target_order_id!, new_return_at: request.return_at }, select: { extension_amount: true } })
      : null;
    const maxReturnAt = extending && request.reject_reason === 'SCHEDULE_CONFLICT' ? await this.extensions.maxReturnAt(request.target_order_id!) : undefined;
    return {
      requestId: request.id, status: request.status,
      ...(done && { newReturnAt: request.return_at.toISOString(), extensionAmount: Number(done.extension_amount) }),
      ...(maxReturnAt !== undefined && { maxReturnAt: maxReturnAt?.toISOString() ?? null }),
      ...(orderId && order && { rentalOrderId: orderId, orderStatus: order.status }),
      ...(request.reject_reason && { reason: request.reject_reason }),
      ...(suggestions && { suggestions }),
    };
  }
}
