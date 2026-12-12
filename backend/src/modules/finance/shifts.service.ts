import { Injectable } from '@nestjs/common';
import type { Prisma, Shift } from '@prisma/client';
import { type AccessScope, branchFilter, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { problems } from '../../platform/problem';
import { isVnDate, startOfVnDay, vnDateOf } from '../../platform/vn-date';
import type { CreateShiftDto, ShiftView } from './finance.dto';

const vnTimeOf = (d: Date): string => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(11, 16);
const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

// Phần ca tối thiểu để thu tiền tại quầy (két gắn với ca). Bàn giao ca làm ở phần ca đầy đủ.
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

  // Ca đang diễn ra của người thu tại chi nhánh; không có thì không thu, chi tiền mặt được.
  async current(tx: Tx, staffId: string, branchId: string): Promise<{ shiftId: string; cashFloatId: string }> {
    const now = this.clock.now();
    const shift = await tx.shift.findFirst({ where: { staff_id: staffId, branch_id: branchId, started_at: { lte: now }, OR: [{ ended_at: null }, { ended_at: { gt: now } }] } });
    if (!shift) throw problems.guardFailed('Bạn chưa có ca đang mở tại chi nhánh này', [{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    return { shiftId: shift.id, cashFloatId: await this.floatOf(tx, shift.id) };
  }

  // ROM không đứng quầy: chi từ két của ca đang mở gần nhất tại chi nhánh, ghi nhận theo người của ca.
  async anyOpen(tx: Tx, branchId: string): Promise<{ cashFloatId: string; staffId: string }> {
    const now = this.clock.now();
    const shift = await tx.shift.findFirst({ where: { branch_id: branchId, started_at: { lte: now }, OR: [{ ended_at: null }, { ended_at: { gt: now } }] }, orderBy: { started_at: 'desc' } });
    if (!shift) throw problems.guardFailed('Chi nhánh chưa có ca đang mở', [{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    return { cashFloatId: await this.floatOf(tx, shift.id), staffId: shift.staff_id };
  }

  private async floatOf(tx: Tx, shiftId: string): Promise<string> {
    return (await tx.cashFloat.upsert({ where: { shift_id: shiftId }, create: { shift_id: shiftId, opening_balance: 0 }, update: {} })).id;
  }
}
