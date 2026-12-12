import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type InternalApiRole, apiRoleOf, sortByPriority } from '../../platform/access/roles';
import type { AccessScope } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch, etagOf } from '../../platform/occ';
import { type Page, pageWindow } from '../../platform/pagination';
import { problems, type ProblemDetail } from '../../platform/problem';
import type { AccountView, CreateAccountDto, ListAccountsQuery, LockAccountDto, RoleAssignmentDto, UpdateAccountDto } from './accounts.dto';
import { normalizeEmail, normalizePhone, isValidPhone } from './identifiers';
import { hashPassword } from './password';
import { AccountSecurityService } from './account-security.service';
import { PasswordResetService, RESET_TTL_MINUTES } from './password-reset.service';
import { RoleAssignmentService } from './role-assignment.service';
import { roleRuleErrors } from './role-rules';
import { SessionService } from './session.service';

const MAX_RESETS_PER_HOUR = 3;

const STAFF_INCLUDE = {
  account: true,
  role_assignments: { where: { revoked_at: null }, include: { role: { select: { name: true } } } },
} as const;

type StaffRow = NonNullable<Awaited<ReturnType<AccountsService['loadStaff']>>>;

@Injectable()
export class AccountsService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly assignments: RoleAssignmentService,
    private readonly sessions: SessionService,
    private readonly resets: PasswordResetService,
    private readonly security: AccountSecurityService,
  ) {}

  private loadStaff(id: string, tx: Tx = this.db.client) {
    return tx.staffAccount.findUnique({ where: { account_id: id }, include: STAFF_INCLUDE });
  }

  private view(s: StaffRow): AccountView {
    const roles = sortByPriority(s.role_assignments.flatMap((a) => apiRoleOf(a.role.name) ?? []));
    return {
      id: s.account_id,
      staffCode: s.staff_code,
      fullName: s.account.full_name,
      email: s.account.email!, // nhân viên: trigger bảo đảm có email
      phone: s.account.phone,
      role: roles[0] ?? null,
      roles,
      branchIds: [...new Set(s.role_assignments.flatMap((a) => (a.branch_id ? [a.branch_id] : [])))],
      status: s.account.status,
      version: s.account.version,
      etag: etagOf(s.account.version),
      createdAt: s.account.created_at.toISOString(),
      lastLoginAt: s.account.last_login_at?.toISOString() ?? null,
    };
  }

  async list(query: ListAccountsQuery): Promise<Page<AccountView>> {
    const { page, pageSize, skip, take } = pageWindow(query);
    const q = query.q?.trim();
    const role = query.role;
    const where = {
      ...(q && { OR: [{ staff_code: { contains: q, mode: 'insensitive' as const } }, { account: { OR: [{ full_name: { contains: q, mode: 'insensitive' as const } }, { email: { contains: q, mode: 'insensitive' as const } }] } }] }),
      ...(role && { role_assignments: { some: { revoked_at: null, role: { name: this.dbNameOf(role) } } } }),
    };
    const [total, rows] = await Promise.all([
      this.db.client.staffAccount.count({ where }),
      this.db.client.staffAccount.findMany({ where, include: STAFF_INCLUDE, orderBy: { staff_code: 'asc' }, skip, take }),
    ]);
    return { items: rows.map((r) => this.view(r)), meta: { total, page, pageSize } };
  }

  private dbNameOf(apiRole: string): string {
    return { GIAM_DOC: 'DIRECTOR', ROM: 'BRANCH_MANAGER', IT_ADMIN: 'IT_ADMIN', NVVH: 'NVVH' }[apiRole] ?? '__none__';
  }

  async get(id: string): Promise<AccountView> {
    const s = await this.loadStaff(id);
    if (!s) throw problems.notFound('Không có tài khoản');
    return this.view(s);
  }

  private async assertBranchesExist(tx: Tx, branchIds: string[]): Promise<void> {
    if (branchIds.length === 0) return;
    const found = await tx.branch.count({ where: { id: { in: branchIds } } });
    if (found !== new Set(branchIds).size) throw problems.validation([{ field: 'branchIds', code: 'INVALID_VALUE' }]);
  }

  private checkRoles(dto: { roles?: string[]; role?: string; branchIds?: string[] }, fallback?: string[]): { roles: InternalApiRole[]; branchIds: string[] } {
    const roles = dto.roles ?? (dto.role ? [dto.role] : (fallback ?? []));
    const branchIds = [...new Set(dto.branchIds ?? [])];
    const { invalid, guard } = roleRuleErrors(roles, branchIds);
    if (invalid.length > 0) throw problems.validation(invalid);
    if (guard.length > 0) throw problems.guardFailed('Tổ hợp vai trò không hợp lệ, vai trò cũ giữ nguyên', guard);
    return { roles: [...new Set(roles)] as InternalApiRole[], branchIds };
  }

  async create(dto: CreateAccountDto): Promise<AccountView> {
    const phone = normalizePhone(dto.phone);
    const errors: ProblemDetail[] = [];
    if (!isValidPhone(phone)) errors.push({ field: 'phone', code: 'INVALID_FORMAT' });
    if (errors.length > 0) throw problems.validation(errors);
    const { roles, branchIds } = this.checkRoles(dto);
    const email = normalizeEmail(dto.email);
    // Tài khoản chưa có mật khẩu dùng được: người dùng đặt mật khẩu qua liên kết IT Admin gửi (UC-27).
    const password_hash = await hashPassword(randomBytes(32).toString('base64url'));

    return this.db.run(async (tx) => {
      await this.assertBranchesExist(tx, branchIds);
      if (await tx.account.findFirst({ where: { OR: [{ email }, { phone }] }, select: { id: true } })) {
        throw problems.conflict('ACCOUNT_ALREADY_EXISTS', 'Email hoặc số điện thoại đã được dùng');
      }
      const [seq] = await tx.$queryRaw<{ code: string }[]>`SELECT 'NV-' || lpad(nextval('staff_code_seq')::text, 4, '0') AS code`;
      const code = seq!.code;
      const account = await tx.account.create({
        data: { email, phone, password_hash, full_name: dto.fullName.trim(), staff: { create: { staff_code: code } } },
      });
      await this.assignments.apply(tx, account.id, roles, branchIds);
      await this.audit.record({ action: 'CREATE', entityType: 'Account', entityId: account.id, entityVersion: 1, toState: 'ACTIVE', payload: { staffCode: code, roles } });
      if (roles.includes('GIAM_DOC')) await this.security.onDirectorGranted(tx, account.id, dto.fullName.trim());
      return this.view((await this.loadStaff(account.id, tx))!);
    });
  }

  async update(id: string, dto: UpdateAccountDto, ifMatch: string | undefined): Promise<AccountView> {
    const phone = dto.phone === undefined ? undefined : normalizePhone(dto.phone);
    if (phone !== undefined && !isValidPhone(phone)) throw problems.validation([{ field: 'phone', code: 'INVALID_FORMAT' }]);
    const email = dto.email === undefined ? undefined : normalizeEmail(dto.email);
    return this.db.run(async (tx) => {
      await this.db.lock('account', [id]);
      const current = await this.loadStaff(id, tx);
      if (!current) throw problems.notFound('Không có tài khoản');
      assertIfMatch(ifMatch, current.account.version);
      for (const [column, value] of [['email', email], ['phone', phone]] as const) {
        if (value !== undefined && value !== current.account[column] && (await tx.account.findFirst({ where: { [column]: value, NOT: { id } }, select: { id: true } }))) {
          throw problems.conflict('ACCOUNT_ALREADY_EXISTS', 'Email hoặc số điện thoại đã được dùng');
        }
      }
      const updated = await tx.account.update({
        where: { id },
        data: { ...(dto.fullName !== undefined && { full_name: dto.fullName.trim() }), ...(email !== undefined && { email }), ...(phone !== undefined && { phone }), version: { increment: 1 } },
      });
      await this.audit.record({ action: 'UPDATE', entityType: 'Account', entityId: id, entityVersion: updated.version });
      const emailChange = email !== undefined && email !== current.account.email ? { from: current.account.email, to: email } : null;
      const phoneChange = phone !== undefined && phone !== current.account.phone ? { from: current.account.phone, to: phone } : null;
      if (emailChange || phoneChange) await this.security.onContactChanged(tx, { accountId: id, email: emailChange, phone: phoneChange });
      return this.view((await this.loadStaff(id, tx))!);
    });
  }

  async setLocked(scope: AccessScope, id: string, lock: boolean, dto: LockAccountDto | undefined, ifMatch: string | undefined): Promise<AccountView & { sessionsRevoked: number }> {
    if (lock && !dto) throw problems.validation([{ field: 'reason', code: 'REQUIRED' }]);
    return this.db.run(async (tx) => {
      await this.db.lock('account', [id]);
      const current = await this.loadStaff(id, tx);
      if (!current) throw problems.notFound('Không có tài khoản');
      assertIfMatch(ifMatch, current.account.version);
      if (lock && id === scope.accountId) throw problems.guardFailed('Không tự khóa tài khoản của mình', [{ code: 'CANNOT_LOCK_SELF', target: 'account' }]);
      const locked = current.account.status === 'LOCKED';
      if (lock === locked) throw problems.conflict('INVALID_TRANSITION', locked ? 'Tài khoản đã bị khóa' : 'Tài khoản chưa bị khóa');
      const updated = await tx.account.update({
        where: { id },
        data: { status: lock ? 'LOCKED' : 'ACTIVE', version: { increment: 1 }, ...(!lock && { failed_login_count: 0, locked_until: null }) },
      });
      const sessionsRevoked = lock ? await this.sessions.revokeAll(id, undefined, tx) : 0;
      await this.audit.record({
        action: lock ? 'LOCK' : 'UNLOCK', entityType: 'Account', entityId: id, entityVersion: updated.version,
        fromState: lock ? 'ACTIVE' : 'LOCKED', toState: lock ? 'LOCKED' : 'ACTIVE', ...(dto && { payload: { reason: dto.reason.trim() } }),
      });
      return { ...this.view((await this.loadStaff(id, tx))!), sessionsRevoked };
    });
  }

  async assignRoles(scope: AccessScope, id: string, dto: RoleAssignmentDto, ifMatch: string | undefined) {
    return this.db.run(async (tx) => {
      await this.db.lock('account', [id]);
      const current = await this.loadStaff(id, tx);
      if (!current) throw problems.notFound('Không có tài khoản');
      assertIfMatch(ifMatch, current.account.version);
      const existing = this.view(current);
      const { roles, branchIds } = this.checkRoles(dto, existing.roles);
      if (id === scope.accountId && !roles.includes('IT_ADMIN')) {
        throw problems.guardFailed('Không tự bỏ vai trò quản trị của mình', [{ code: 'CANNOT_CHANGE_SELF', target: 'roles' }]);
      }
      await this.assertBranchesExist(tx, branchIds);
      await this.assignments.apply(tx, id, roles, branchIds);
      const updated = await tx.account.update({ where: { id }, data: { version: { increment: 1 } } });
      // Đăng nhập lại để nhận quyền mới (docs/backend/06 mục 1).
      const sessionsRevoked = await this.sessions.revokeAll(id, undefined, tx);
      await this.audit.record({ action: 'UPDATE_ROLES', entityType: 'Account', entityId: id, entityVersion: updated.version, payload: { roles, branchIds } });
      if (roles.includes('GIAM_DOC') && !existing.roles.includes('GIAM_DOC')) await this.security.onDirectorGranted(tx, id, current.account.full_name);
      return { ...this.view((await this.loadStaff(id, tx))!), sessionsRevoked };
    });
  }

  async sendPasswordReset(id: string): Promise<{ sentTo: string; expiresInMinutes: number }> {
    const account = await this.db.client.account.findUnique({ where: { id }, include: { customer: true } });
    if (!account) throw problems.notFound('Không có tài khoản');
    if (account.status !== 'ACTIVE') throw problems.guardFailed('Tài khoản đang bị khóa, mở khóa trước khi gửi liên kết', [{ code: 'ACCOUNT_LOCKED', target: 'account' }]);
    const { email } = account;
    if (!email) throw problems.guardFailed('Tài khoản chưa có email để nhận liên kết', [{ code: 'NO_EMAIL', target: 'account' }]);
    // Chặn dùng nút gửi liên kết để spam thư: tối đa 3 liên kết mỗi giờ cho mỗi tài khoản.
    const since = new Date(this.clock.now().getTime() - 3600_000);
    const recent = await this.db.client.passwordResetToken.findMany({ where: { account_id: id, created_at: { gt: since } }, orderBy: { created_at: 'asc' }, select: { created_at: true } });
    if (recent.length >= MAX_RESETS_PER_HOUR) throw problems.rateLimited('Đã gửi quá nhiều liên kết cho tài khoản này, thử lại sau', (recent[0]!.created_at.getTime() + 3600_000 - this.clock.now().getTime()) / 1000);
    const sentTo = await this.resets.issue({ id, email }, account.customer ? 'customer' : 'internal');
    await this.audit.record({ action: 'PASSWORD_RESET_SENT', entityType: 'Account', entityId: id });
    return { sentTo, expiresInMinutes: RESET_TTL_MINUTES };
  }
}
