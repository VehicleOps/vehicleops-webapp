import { Injectable } from '@nestjs/common';
import type { Prisma, Shift } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { problems } from '../../platform/problem';
import { isVnDate, startOfVnDay, vnDateOf } from '../../platform/vn-date';
import type { CreateShiftDto, CurrentShiftView, ShiftView } from './finance.dto';

const vnTimeOf = (d: Date): string => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(11, 16);
const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export async function cashTotals(tx: Tx, shiftId: string) {
  const float = await tx.cashFloat.findUnique({ where: { shift_id: shiftId } });
  if (!float) return null;
  const totals = await tx.payment.groupBy({
    by: ['direction'], where: { cash_float_id: float.id, method: 'CASH', status: 'SUCCESS' }, _sum: { amount: true }, _count: true,
  });
  const net = totals.reduce((sum, p) => sum + (p.direction === 'IN' ? 1 : -1) * Number(p._sum.amount), 0);
  // Mở két và mỗi giao dịch đều làm mất hiệu lực số đếm, kể cả khi thu và chi bù trừ nhau.
  const revision = totals.reduce((count, p) => count + p._count, 1);
  return { openingBalance: Number(float.opening_balance), net, balance: Number(float.opening_balance) + net, revision };
}

async function pendingHandover(tx: Tx, shift: Shift) {
  // H04 đã gắn đích danh ca nhận, không để biên bản khác của chi nhánh che mất.
  const incoming = await tx.shiftHandover.findUnique({
    where: { to_shift_id: shift.id }, select: { id: true, status: true },
  });
  if (incoming) return incoming.status === 'DISCREPANCY' ? incoming.id : null;
  const previous = { branch_id: shift.branch_id, staff_id: { not: shift.staff_id }, started_at: { lt: shift.started_at } };
  // Đọc cùng một lần để không bỏ sót H02 giữa lúc kiểm tra nháp và bản đã gửi.
  const waiting = await tx.shiftHandover.findMany({
    where: { from_shift: previous, OR: [
      { status: { in: ['SUBMITTED', 'ESCALATED'] } },
      // Nháp của ca đã kết thúc từ hôm trước không khóa ca đầu ngày (D-62).
      { status: 'DRAFT', from_shift: { OR: [
        { ended_at: null }, { ended_at: { gte: startOfVnDay(vnDateOf(shift.started_at)) } },
      ] } },
    ] },
    orderBy: { submitted_at: 'desc' }, select: { id: true, status: true },
  });
  return waiting.find((row) => row.status === 'SUBMITTED')?.id ?? waiting[0]?.id ?? null;
}

export async function assertHandoverReady(tx: Tx, shift: Shift) {
  if (await pendingHandover(tx, shift)) {
    throw problems.guardFailed('Cần hoàn tất tiếp nhận bàn giao', [{ code: 'HANDOVER_REQUIRED', target: 'shift' }]);
  }
}

@Injectable()
export class ShiftsService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  // ERD lưu mỗi người một dòng ca; API gộp các dòng cùng chi nhánh, cùng khung giờ.
  private group(rows: Shift[]): ShiftView[] {
    const groups = new Map<string, ShiftView>();
    for (const s of rows) {
      const key = `${s.branch_id}|${s.started_at.toISOString()}|${s.ended_at?.toISOString()}`;
      const view = groups.get(key) ?? { id: s.id, branchId: s.branch_id, date: vnDateOf(s.started_at), startTime: vnTimeOf(s.started_at), endTime: s.ended_at ? vnTimeOf(s.ended_at) : '', staffIds: [] };
      view.staffIds.push(s.staff_id);
      groups.set(key, view);
    }
    return [...groups.values()];
  }

  async list(scope: AccessScope): Promise<{ items: ShiftView[]; meta: { total: number } }> {
    const scoped = branchFilter(scope);
    const where: Prisma.ShiftWhereInput = { ...(scoped && { branch_id: scoped }), ...(scope.activeRole === 'NVVH' && { staff_id: scope.accountId }) };
    const items = this.group(await this.db.client.shift.findMany({ where, orderBy: [{ started_at: 'desc' }, { id: 'asc' }], take: 200 }));
    return { items, meta: { total: items.length } };
  }

  async create(scope: AccessScope, dto: CreateShiftDto): Promise<ShiftView> {
    if (!isVnDate(dto.date)) throw problems.validation([{ field: 'date', code: 'INVALID_DATE' }]);
    if (!canAccessBranch(scope, dto.branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const start = new Date(startOfVnDay(dto.date).getTime() + minutesOf(dto.startTime) * 60_000);
    const overnight = dto.endTime <= dto.startTime ? 24 * 60 : 0;
    const end = new Date(startOfVnDay(dto.date).getTime() + (minutesOf(dto.endTime) + overnight) * 60_000);
    if (end <= this.clock.now()) throw problems.validation([{ field: 'endTime', code: 'IN_PAST' }]);

    return this.db.run(async (tx) => {
      await this.db.lock('account', dto.staffIds);
      // FR-31: chỉ NVVH đang hoạt động, được gán chi nhánh này, không trùng ca khác.
      const eligible = await tx.account.findMany({
        where: { id: { in: dto.staffIds }, status: 'ACTIVE', staff: { role_assignments: { some: { revoked_at: null, branch_id: dto.branchId, role: { name: 'NVVH' } } } } },
        select: { id: true },
      });
      const busy = await tx.shift.findMany({ where: { staff_id: { in: dto.staffIds }, started_at: { lt: end }, OR: [{ ended_at: null }, { ended_at: { gt: start } }] }, select: { staff_id: true } });
      const bad = dto.staffIds.filter((id) => !eligible.some((e) => e.id === id) || busy.some((b) => b.staff_id === id));
      if (bad.length > 0) throw problems.guardFailed('Nhân viên không đủ điều kiện xếp ca', bad.map((id) => ({ code: 'ASSIGNEE_NOT_ELIGIBLE', target: id })));

      const rows: Shift[] = [];
      for (const staffId of dto.staffIds) rows.push(await tx.shift.create({ data: { branch_id: dto.branchId, staff_id: staffId, started_at: start, ended_at: end } }));
      await this.audit.record({ action: 'CREATE', entityType: 'Shift', entityId: rows[0]!.id, branchId: dto.branchId, payload: { staffIds: dto.staffIds } });
      return this.group(rows)[0]!;
    });
  }

  private active(staffId: string, branchId: Prisma.ShiftWhereInput['branch_id']): Prisma.ShiftWhereInput {
    const now = this.clock.now();
    return { staff_id: staffId, branch_id: branchId, started_at: { lte: now }, OR: [{ ended_at: null }, { ended_at: { gt: now } }] };
  }

  async viewCurrent(scope: AccessScope): Promise<CurrentShiftView> {
    const tx = this.db.client;
    const shift = await tx.shift.findFirst({ where: this.active(scope.accountId, branchFilter(scope)) });
    const cash = shift && await cashTotals(tx, shift.id);
    return {
      shiftId: shift?.id ?? null, openingBalance: cash?.openingBalance ?? null, balance: cash?.balance ?? null,
      pendingHandoverId: shift && !cash ? await pendingHandover(tx, shift) : null,
    };
  }

  private async lockedShift(tx: Tx, id: string, staffId: string, branchId: Prisma.ShiftWhereInput['branch_id']) {
    await this.db.lock('shift', [id]);
    const shift = await tx.shift.findFirst({
      where: { id, ...this.active(staffId, branchId) },
      include: { cash_float: true, handover_from: { select: { status: true } } },
    });
    if (!shift || (shift.handover_from && shift.handover_from.status !== 'DRAFT')) {
      throw problems.guardFailed('Ca không còn mở để thu chi', [{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    }
    return shift;
  }

  async open(scope: AccessScope, id: string, openingBalance: number): Promise<CurrentShiftView> {
    return this.db.run(async (tx) => {
      const shift = await this.lockedShift(tx, id, scope.accountId, branchFilter(scope));
      if (shift.cash_float) throw problems.guardFailed('Két đã mở', [{ code: 'CASH_FLOAT_ALREADY_OPEN', target: 'shift' }]);
      await assertHandoverReady(tx, shift);
      const float = await tx.cashFloat.create({ data: { shift_id: id, opening_balance: openingBalance } });
      await this.audit.record({ action: 'OPEN', entityType: 'CashFloat', entityId: float.id, branchId: shift.branch_id, payload: { shiftId: id, openingBalance } });
      return { shiftId: id, openingBalance, balance: openingBalance, pendingHandoverId: null };
    });
  }

  async current(tx: Tx, staffId: string, branchId: string, payout = 0): Promise<{ shiftId: string; cashFloatId: string }> {
    const active = await tx.shift.findFirst({ where: this.active(staffId, branchId), select: { id: true } });
    if (!active) throw problems.guardFailed('Bạn chưa có ca đang mở tại chi nhánh này', [{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    const shift = await this.lockedShift(tx, active.id, staffId, branchId);
    const float = shift.cash_float;
    if (!float || float.closing_balance !== null) throw problems.guardFailed('Cần mở két đầu ca', [{ code: 'CASH_FLOAT_NOT_OPEN', target: 'shift' }]);
    await this.db.lock('cash_float', [float.id]);
    // D-62: truy vấn riêng sau khóa để thấy cả các khoản vừa được giao dịch trước ghi nhận.
    if (payout > 0 && ((await cashTotals(tx, shift.id))?.balance ?? 0) < payout) {
      throw problems.guardFailed('Két không đủ tiền mặt để chi khoản này', [{ code: 'INSUFFICIENT_CASH', target: 'cashFloat' }]);
    }
    return { shiftId: shift.id, cashFloatId: float.id };
  }
}
