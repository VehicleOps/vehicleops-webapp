import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { assertIfMatch } from '../../platform/occ';
import { Database } from '../../platform/database';
import { type Page, pageWindow } from '../../platform/pagination';
import { problems } from '../../platform/problem';
import type { DepositListQuery, DepositRecord } from './deposits.dto';
import { remainingDebt } from './pending-refund';
import { isRentalCharge } from './rental-fee';

const INCLUDE = {
  payments: { where: { purpose: 'DEBT_PAYMENT' } },
  written_off_by: { select: { account_id: true, account: { select: { full_name: true } } } },
  rental_order: { select: { return_branch_id: true, actual_pickup_at: true, order_charges: { orderBy: { created_at: 'asc' } } } },
} satisfies Prisma.DepositInclude;
type Row = Prisma.DepositGetPayload<{ include: typeof INCLUDE }>;

const CHARGE_LABEL: Record<string, string> = { OTHER: 'Phí trả xe trễ', EXTENSION: 'Phí gia hạn', INCIDENT: 'Đền bù sự cố', DISCREPANCY: 'Hư hỏng khi nhận lại' };

@Injectable()
export class DepositsService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  // Ngày phát sinh nợ không có cột riêng: lấy từ lưu vết của lần quyết toán.
  private async debtSince(ids: string[]): Promise<Map<string, Date>> {
    const events = await this.db.client.auditEvent.findMany({ where: { entity_type: 'Deposit', entity_id: { in: ids }, to_state: 'DEBT' }, select: { entity_id: true, occurred_at: true }, orderBy: { occurred_at: 'asc' } });
    return new Map(events.map((e) => [e.entity_id!, e.occurred_at]));
  }

  // Lần nhắc nợ không có bảng riêng (C-82): là thông báo, chi tiết ở lưu vết.
  private async reminders(id: string): Promise<{ at: string; byName: string; note: string | null }[]> {
    const events = await this.db.client.auditEvent.findMany({ where: { entity_type: 'Deposit', entity_id: id, action: 'REMIND_DEBT' }, orderBy: { occurred_at: 'asc' } });
    return events.map((e) => ({ at: e.occurred_at.toISOString(), ...(e.payload as { byName: string; note: string | null }) }));
  }

  async remind(scope: AccessScope, id: string, ifMatch: string | undefined, note: string | undefined): Promise<DepositRecord> {
    return this.db.run(async (tx) => {
      await this.db.lock('deposit', [id]);
      const row = await tx.deposit.findUnique({ where: { id }, include: INCLUDE });
      if (!row) throw problems.notFound('Không có khoản cọc');
      if (!canAccessBranch(scope, row.rental_order.return_branch_id)) throw problems.forbidden('Khoản cọc thuộc chi nhánh khác');
      assertIfMatch(ifMatch, row.version);
      const due = remainingDebt(row, row.payments);
      if (row.status !== 'DEBT' || due <= 0) throw problems.conflict('INVALID_TRANSITION', 'Đơn không còn công nợ để nhắc');
      const me = await tx.account.findUniqueOrThrow({ where: { id: scope.accountId }, select: { full_name: true } });
      const order = await tx.rentalOrder.findUniqueOrThrow({ where: { id: row.rental_order_id }, select: { customer_id: true } });
      const updated = await tx.deposit.update({ where: { id }, data: { version: { increment: 1 } } });
      await this.audit.record({ action: 'REMIND_DEBT', entityType: 'Deposit', entityId: id, entityVersion: updated.version, branchId: row.rental_order.return_branch_id, payload: { byName: me.full_name, note: note?.trim() || null } });
      await tx.notification.create({ data: { recipient_account_id: order.customer_id, notif_type: 'DEBT_REMINDER', channel: 'IN_APP', ref_type: 'RentalOrder', ref_id: row.rental_order_id, sent_at: this.clock.now(), content: `Bạn còn công nợ ${due.toLocaleString('vi-VN')} đ. Vui lòng thanh toán sớm.` } });
      return this.get(scope, id);
    });
  }

  private view(d: Row, since: Date | undefined): DepositRecord {
    return {
      id: d.id, rentalOrderId: d.rental_order_id, status: d.status, amount: Number(d.required_amount), deductedAmount: Number(d.deducted_amount),
      holdbackAmount: Number(d.holdback_amount), holdbackUntil: d.holdback_until?.toISOString() ?? null, debtAmount: remainingDebt(d, d.payments), debtSince: since?.toISOString() ?? null,
      overdueDebt: d.status === 'DEBT' && d.holdback_until !== null && d.holdback_until <= this.clock.now(), version: d.version,
      writtenOff: d.written_off_by ? { by: d.written_off_by.account_id, byName: d.written_off_by.account.full_name, at: d.closed_at?.toISOString() ?? null, reason: d.writeoff_reason } : null,
      deductions: d.rental_order.order_charges
        .filter((c) => !isRentalCharge(c, d.rental_order.actual_pickup_at))
        .map((c) => ({ id: c.id, reason: CHARGE_LABEL[c.charge_type]!, amount: Number(c.amount), status: c.status })),
    };
  }

  async list(scope: AccessScope, query: DepositListQuery): Promise<Page<DepositRecord>> {
    if (query.branchId && !canAccessBranch(scope, query.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const scoped = branchFilter(scope);
    const where: Prisma.DepositWhereInput = {
      rental_order: { ...(query.branchId ? { return_branch_id: query.branchId } : scoped && { return_branch_id: scoped }), ...(query.customerId && { customer_id: query.customerId }) },
      ...(query.status && { status: { in: query.status.split(',').map((s) => s.trim()).filter(Boolean) } }),
      ...(query.overdue === 'true' && { AND: [{ status: 'DEBT', holdback_until: { lte: this.clock.now() } }] }),
    };
    const { page, pageSize, skip, take } = pageWindow(query);
    const [total, rows] = await Promise.all([
      this.db.client.deposit.count({ where }),
      this.db.client.deposit.findMany({ where, include: INCLUDE, orderBy: [{ holdback_until: 'asc' }, { id: 'asc' }], skip, take }),
    ]);
    const since = await this.debtSince(rows.map((r) => r.id));
    return { items: rows.map((r) => this.view(r, since.get(r.id))), meta: { total, page, pageSize } };
  }

  async get(scope: AccessScope, id: string): Promise<DepositRecord> {
    const row = await this.db.client.deposit.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw problems.notFound('Không có khoản cọc');
    if (!canAccessBranch(scope, row.rental_order.return_branch_id)) throw problems.forbidden('Khoản cọc thuộc chi nhánh khác');
    return { ...this.view(row, (await this.debtSince([id])).get(id)), reminders: await this.reminders(id) };
  }
}
