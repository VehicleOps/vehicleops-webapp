import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AccessScope } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { assertIfMatch } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { FilesService } from '../files/files.service';
import { PolicyService, RENTAL_TERMS } from '../policy/policy.service';
import { canCancelFor, canSeeOrder } from './order-policy';
import type { ContractView } from './orders.dto';

const INCLUDE = {
  price_snapshot: true,
  contract: true,
  customer: { select: { account: { select: { full_name: true, phone: true } } } },
  model: { select: { brand: true, model_name: true } },
  pickup_branch: { select: { name: true, address: true } },
  return_branch: { select: { name: true } },
} satisfies Prisma.RentalOrderInclude;
type Row = Prisma.RentalOrderGetPayload<{ include: typeof INCLUDE }>;

const money = (v: unknown): string => `${Number(v).toLocaleString('vi-VN')} đ`;
const moment = (d: Date): string => d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const SEPARATOR = '\n\n';

// Người xác nhận hợp đồng: chính khách (trực tuyến) hoặc NVVH, ROM làm cùng khách tại quầy (TN-19c).
@Injectable()
export class ContractService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly policies: PolicyService,
  ) {}

  private async load(scope: AccessScope, orderId: string): Promise<Row> {
    const order = await this.db.client.rentalOrder.findUnique({ where: { id: orderId }, include: INCLUDE });
    if (!order) throw problems.notFound('Không có đơn');
    if (!canSeeOrder(scope, order)) throw problems.forbidden('Đơn ngoài phạm vi');
    if (!order.price_snapshot) throw problems.notFound('Đơn chưa chốt giá nên chưa có hợp đồng');
    return order;
  }

  private sections(order: Row, terms: { versionNo: number; content: string }): string[] {
    const s = order.price_snapshot!;
    return [
      `Hợp đồng thuê phương tiện tự lái, đơn ${order.id}`,
      `Bên thuê: ${order.customer.account.full_name}, số điện thoại ${order.customer.account.phone}`,
      `Phương tiện: ${order.model.brand} ${order.model.model_name}. Nhận tại ${order.pickup_branch.name} (${order.pickup_branch.address}), trả tại ${order.return_branch.name}`,
      `Thời gian thuê: ${moment(order.pickup_at)} đến ${moment(order.return_at)}`,
      `Tiền thuê ${money(s.rental_amount)}; phụ phí điều chuyển ${money(s.one_way_fee)}; tiền cọc ${money(s.deposit_amount)}`,
      `Điều khoản thuê, phiên bản ${terms.versionNo}:\n${terms.content}`,
    ];
  }

  private async currentTerms() {
    const terms = (await this.policies.currentVersions([RENTAL_TERMS])).get(RENTAL_TERMS);
    if (!terms) throw problems.guardFailed('Chưa có điều khoản thuê hiện hành', [{ code: 'NOT_ELIGIBLE', target: 'terms' }]);
    return terms;
  }

  // Đã xác nhận thì trả đúng nội dung đã lưu; chưa thì dựng theo điều khoản hiện hành.
  async view(scope: AccessScope, orderId: string): Promise<ContractView> {
    const order = await this.load(scope, orderId);
    const contract = order.contract;
    if (contract?.confirmed_at) {
      const [text, file] = await Promise.all([
        this.files.read('CONTRACT', contract.object_key),
        this.db.client.storedFile.findUniqueOrThrow({ where: { object_key: contract.object_key }, select: { id: true } }),
      ]);
      return { rentalOrderId: orderId, termsVersion: String(contract.version_no), accepted: true, acceptedAt: contract.confirmed_at.toISOString(), fileId: file.id, sections: text.toString('utf8').split(SEPARATOR) };
    }
    const terms = await this.currentTerms();
    return { rentalOrderId: orderId, termsVersion: String(terms.versionNo), accepted: false, acceptedAt: null, fileId: null, sections: this.sections(order, terms) };
  }

  async accept(scope: AccessScope, orderId: string, ifMatch: string | undefined, termsVersion: string | undefined): Promise<void> {
    const order = await this.load(scope, orderId);
    if (!canCancelFor(scope, order)) throw problems.forbidden('Không được xác nhận hợp đồng của đơn này');
    assertIfMatch(ifMatch, order.version);
    if (order.status !== 'CONFIRMED' || order.contract) throw problems.conflict('INVALID_TRANSITION', 'Đơn không ở trạng thái chờ xác nhận hợp đồng');
    const terms = await this.currentTerms();
    if (termsVersion !== undefined && termsVersion !== String(terms.versionNo)) {
      throw problems.guardFailed('Điều khoản vừa thay đổi, hãy đọc lại', [{ code: 'TERMS_VERSION_OUTDATED', target: 'termsVersion' }]);
    }
    const file = await this.files.putGenerated('CONTRACT', Buffer.from(this.sections(order, terms).join(SEPARATOR), 'utf8'), 'text/plain; charset=utf-8');

    await this.db.run(async (tx) => {
      await this.db.lock('rental_order', [orderId]);
      const current = await tx.rentalOrder.findUniqueOrThrow({ where: { id: orderId }, include: { contract: { select: { id: true } } } });
      assertIfMatch(ifMatch, current.version);
      if (current.status !== 'CONFIRMED' || current.contract) throw problems.conflict('INVALID_TRANSITION', 'Đơn không ở trạng thái chờ xác nhận hợp đồng');
      await this.files.record(tx, 'CONTRACT', file);
      const contract = await tx.rentalContract.create({
        data: {
          rental_order_id: orderId, policy_id: terms.policyId, version_no: terms.versionNo, content_hash: file.checksum, object_key: file.objectKey,
          effective_from: current.pickup_at, effective_to: current.return_at, confirmed_at: this.clock.now(),
        },
      });
      const updated = await tx.rentalOrder.update({ where: { id: orderId }, data: { version: { increment: 1 } } });
      await this.audit.record({ action: 'CONTRACT_ACCEPTED', entityType: 'RentalOrder', entityId: orderId, entityVersion: updated.version, branchId: current.pickup_branch_id, payload: { contractId: contract.id, termsVersion: terms.versionNo, hash: file.checksum } });
    });
  }
}
