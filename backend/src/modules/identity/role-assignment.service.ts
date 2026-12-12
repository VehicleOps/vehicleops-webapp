import { Injectable } from '@nestjs/common';
import { dbRoleName, type InternalApiRole } from '../../platform/access/roles';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { problems } from '../../platform/problem';
import { isBranchRole } from './role-rules';

@Injectable()
export class RoleAssignmentService {
  constructor(private readonly db: Database, private readonly clock: Clock) {}

  // Đặt tập vai trò và chi nhánh của một nhân viên: thu hồi lượt gán không còn, thêm lượt gán mới.
  // ROM là duy nhất mỗi chi nhánh (C-75); ứng dụng kiểm trước để trả mã nghiệp vụ, trigger của nhóm là chốt chặn cuối.
  async apply(tx: Tx, staffId: string, roles: InternalApiRole[], branchIds: string[]): Promise<void> {
    const roleRows = await tx.role.findMany({ select: { id: true, name: true } });
    const roleId = (r: InternalApiRole) => roleRows.find((x) => x.name === dbRoleName(r))!.id;

    const desired = roles.flatMap((r) => (isBranchRole(r) ? branchIds.map((b) => ({ role: r, branchId: b })) : [{ role: r, branchId: null as string | null }]));
    const current = await tx.roleAssignment.findMany({ where: { staff_id: staffId, revoked_at: null }, include: { role: { select: { name: true } } } });
    const key = (name: string, branch: string | null) => `${name}|${branch ?? ''}`;
    const wanted = new Set(desired.map((d) => key(dbRoleName(d.role), d.branchId)));
    const have = new Set(current.map((c) => key(c.role.name, c.branch_id)));

    const missingRom = current.filter((c) => c.role.name === 'BRANCH_MANAGER' && !wanted.has(key(c.role.name, c.branch_id)) && c.branch_id);
    const orphaned: string[] = [];
    for (const c of missingRom) {
      const branch = await tx.branch.findUniqueOrThrow({ where: { id: c.branch_id! }, select: { is_active: true } });
      if (branch.is_active) orphaned.push(c.branch_id!);
    }
    if (orphaned.length > 0) throw problems.guardFailed('Chi nhánh đang hoạt động sẽ không còn quản lý vận hành', [{ code: 'BRANCH_WITHOUT_MANAGER', target: 'branchIds' }]);

    const takenBy = await tx.roleAssignment.findFirst({
      where: { revoked_at: null, role: { name: 'BRANCH_MANAGER' }, staff_id: { not: staffId }, branch_id: { in: desired.filter((d) => d.role === 'ROM').map((d) => d.branchId!) } },
      select: { branch_id: true },
    });
    if (takenBy) throw problems.guardFailed('Chi nhánh đã có quản lý vận hành', [{ code: 'BRANCH_MANAGER_EXISTS', target: 'branchIds' }]);

    const now = this.clock.now();
    for (const c of current) {
      if (!wanted.has(key(c.role.name, c.branch_id))) await tx.roleAssignment.update({ where: { id: c.id }, data: { revoked_at: now } });
    }
    for (const d of desired) {
      if (!have.has(key(dbRoleName(d.role), d.branchId))) {
        await tx.roleAssignment.create({ data: { staff_id: staffId, role_id: roleId(d.role), branch_id: d.branchId, assigned_at: now } });
      }
    }
  }
}
