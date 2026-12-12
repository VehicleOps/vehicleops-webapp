import { Injectable } from '@nestjs/common';
import { type InternalApiRole, apiRoleOf, isValidRoleSet } from '../../platform/access/roles';
import type { AccessScope } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch, etagOf } from '../../platform/occ';
import { problems } from '../../platform/problem';
import type { BranchView, CreateBranchDto, UpdateBranchDto } from './branches.dto';
import { SessionService } from './session.service';

const MANAGER = { where: { revoked_at: null, role: { name: 'BRANCH_MANAGER' } }, include: { staff: { include: { account: true } } } } as const;

type BranchRow = NonNullable<Awaited<ReturnType<BranchesService['load']>>>;

@Injectable()
export class BranchesService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
  ) {}

  private load(id: string, tx: Tx = this.db.client) {
    return tx.branch.findUnique({ where: { id }, include: { role_assignments: MANAGER, _count: { select: { vehicles: { where: { status: { not: 'RETIRED' } } } } } } });
  }

  // Khách và người chưa đăng nhập không thấy người phụ trách và số xe (docs/backend/04 mục 5).
  private view(b: BranchRow, staffView: boolean): BranchView {
    const base: BranchView = { id: b.id, name: b.name, address: b.address, phone: b.phone, status: b.is_active ? 'ACTIVE' : 'INACTIVE', version: b.version, etag: etagOf(b.version) };
    if (!staffView) return base;
    const m = b.role_assignments[0]?.staff;
    return { ...base, manager: m ? { id: m.account_id, staffCode: m.staff_code, fullName: m.account.full_name, phone: m.account.phone } : null, vehicleCount: b._count.vehicles };
  }

  private isStaff = (scope: AccessScope | undefined): boolean => scope !== undefined && scope.audience === 'internal';

  async list(scope: AccessScope | undefined) {
    const staff = this.isStaff(scope);
    const rows = await this.db.client.branch.findMany({
      where: staff ? {} : { is_active: true },
      include: { role_assignments: MANAGER, _count: { select: { vehicles: { where: { status: { not: 'RETIRED' } } } } } },
      orderBy: { name: 'asc' },
    });
    return { items: rows.map((r) => this.view(r, staff)), meta: { total: rows.length } };
  }

  async get(id: string, scope: AccessScope | undefined): Promise<BranchView> {
    const staff = this.isStaff(scope);
    const row = await this.load(id);
    if (!row || (!row.is_active && !staff)) throw problems.notFound('Không có chi nhánh');
    return this.view(row, staff);
  }

  async create(dto: CreateBranchDto): Promise<BranchView> {
    return this.db.run(async (tx) => {
      // Chi nhánh mới ở trạng thái ngưng cho tới khi có quản lý (BRANCH_WITHOUT_MANAGER).
      const created = await tx.branch.create({ data: { name: dto.name.trim(), address: dto.address.trim(), phone: dto.phone.trim(), is_active: false } });
      await this.audit.record({ action: 'CREATE', entityType: 'Branch', entityId: created.id, entityVersion: 1, toState: 'INACTIVE', branchId: created.id });
      return this.view((await this.load(created.id, tx))!, true);
    });
  }

  async update(id: string, dto: UpdateBranchDto, ifMatch: string | undefined): Promise<BranchView> {
    return this.db.run(async (tx) => {
      await tx.$queryRaw`SELECT id FROM branch WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await this.load(id, tx);
      if (!current) throw problems.notFound('Không có chi nhánh');
      assertIfMatch(ifMatch, current.version);
      const activate = dto.status === 'ACTIVE' && !current.is_active;
      if (activate && current.role_assignments.length === 0) {
        throw problems.guardFailed('Chi nhánh chưa có quản lý vận hành', [{ code: 'BRANCH_WITHOUT_MANAGER', target: 'manager' }]);
      }
      const updated = await tx.branch.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name.trim() }),
          ...(dto.address !== undefined && { address: dto.address.trim() }),
          ...(dto.phone !== undefined && { phone: dto.phone.trim() }),
          ...(dto.status !== undefined && { is_active: dto.status === 'ACTIVE' }),
          version: { increment: 1 },
        },
      });
      await this.audit.record({
        action: 'UPDATE', entityType: 'Branch', entityId: id, entityVersion: updated.version, branchId: id,
        ...(dto.status !== undefined && { fromState: current.is_active ? 'ACTIVE' : 'INACTIVE', toState: dto.status }),
      });
      return this.view((await this.load(id, tx))!, true);
    });
  }

  // Thay ROM trong một giao dịch để chi nhánh đang hoạt động không có lúc nào thiếu hoặc thừa ROM (C-75).
  async setManager(id: string, staffId: string, ifMatch: string | undefined): Promise<BranchView> {
    return this.db.run(async (tx) => {
      await tx.$queryRaw`SELECT id FROM branch WHERE id = ${id}::uuid FOR UPDATE`;
      const branch = await this.load(id, tx);
      if (!branch) throw problems.notFound('Không có chi nhánh');
      assertIfMatch(ifMatch, branch.version);
      const staff = await tx.staffAccount.findUnique({ where: { account_id: staffId }, include: { account: true, role_assignments: { where: { revoked_at: null }, include: { role: true } } } });
      if (!staff) throw problems.validation([{ field: 'staffId', code: 'INVALID_VALUE' }]);
      if (staff.account.status !== 'ACTIVE') throw problems.guardFailed('Tài khoản đang bị khóa', [{ code: 'ACCOUNT_LOCKED', target: 'staffId' }]);
      const old = branch.role_assignments[0];
      if (old?.staff_id === staffId) return this.view(branch, true);

      const roles = [...new Set(staff.role_assignments.flatMap((a) => apiRoleOf(a.role.name) ?? []))] as InternalApiRole[];
      if (!isValidRoleSet([...roles, 'ROM'])) {
        throw problems.guardFailed('Tổ hợp vai trò không hợp lệ', [{ code: roles.includes('IT_ADMIN') ? 'IT_ADMIN_CANNOT_COMBINE' : 'ROLE_COMBINATION_NOT_ALLOWED', target: 'staffId' }]);
      }
      const now = this.clock.now();
      if (old) await tx.roleAssignment.update({ where: { id: old.id }, data: { revoked_at: now } });
      const rom = await tx.role.findUniqueOrThrow({ where: { name: 'BRANCH_MANAGER' } });
      await tx.roleAssignment.create({ data: { staff_id: staffId, role_id: rom.id, branch_id: id, assigned_at: now } });
      const updated = await tx.branch.update({ where: { id }, data: { version: { increment: 1 } } });
      for (const who of [old?.staff_id, staffId]) if (who) await this.sessions.revokeAll(who, undefined, tx);
      await this.audit.record({
        action: 'CHANGE_MANAGER', entityType: 'Branch', entityId: id, entityVersion: updated.version, branchId: id,
        ...(old && { fromState: old.staff_id }), toState: staffId,
      });
      return this.view((await this.load(id, tx))!, true);
    });
  }
}
