import { Injectable } from '@nestjs/common';
import { Database } from '../../platform/database';
import { AuditService } from '../../platform/audit';
import { assertIfMatch } from '../../platform/occ';
import { problems, type ProblemDetail } from '../../platform/problem';
import { abilityFor, asSubject, type AccessScope } from '../../platform/access/scope';
import type { ChangePasswordDto, UpdateMeDto } from './dto';
import { isValidPhone, normalizeEmail, normalizePhone } from './identifiers';
import { hashPassword, passwordErrors, verifyPassword } from './password';
import { toMeView } from './me.view';
import { AccountSecurityService } from './account-security.service';
import { PrincipalService } from './principal';
import { SessionService } from './session.service';

const MAX_PASSWORD_CHECK_FAILURES = 5;

@Injectable()
export class MeService {
  constructor(
    private readonly db: Database,
    private readonly audit: AuditService,
    private readonly principals: PrincipalService,
    private readonly sessions: SessionService,
    private readonly security: AccountSecurityService,
  ) {}

  async get(scope: AccessScope) {
    const account = await this.db.client.account.findUniqueOrThrow({ where: { id: scope.accountId } });
    if (!abilityFor(scope).can('read', asSubject('Account', account))) throw problems.forbidden('Không có quyền xem tài khoản này');
    const principal = await this.principals.load(scope.accountId);
    if (!principal) throw problems.notFound('Không tìm thấy tài khoản');
    const branchIds = [...new Set(Object.values(principal.roleBranches).flat())];
    return { view: toMeView(account, principal, scope.activeRole, branchIds), version: account.version };
  }

  async update(scope: AccessScope, familyId: string, dto: UpdateMeDto, ifMatch: string | undefined) {
    const phone = dto.phone === undefined ? undefined : normalizePhone(dto.phone);
    const email = dto.email === undefined ? undefined : normalizeEmail(dto.email);
    const errors: ProblemDetail[] = [];
    if (phone !== undefined && !isValidPhone(phone)) errors.push({ field: 'phone', code: 'INVALID_FORMAT' });
    // Tài khoản nội bộ do IT Admin quản lý email, điện thoại (HT-01).
    if (scope.audience === 'internal') {
      if (email !== undefined) errors.push({ field: 'email', code: 'NOT_EDITABLE' });
      if (phone !== undefined) errors.push({ field: 'phone', code: 'NOT_EDITABLE' });
    }
    if (errors.length > 0) throw problems.validation(errors);

    await this.db.run(async (tx) => {
      await this.db.lock('account', [scope.accountId]);
      const current = await tx.account.findUniqueOrThrow({ where: { id: scope.accountId } });
      if (!abilityFor(scope).can('update', asSubject('Account', current))) throw problems.forbidden('Không có quyền sửa tài khoản này');
      assertIfMatch(ifMatch, current.version);
      for (const [column, value] of [['email', email], ['phone', phone]] as const) {
        if (value === undefined || value === current[column]) continue;
        if (await tx.account.findFirst({ where: { [column]: value, NOT: { id: current.id } }, select: { id: true } })) {
          throw problems.conflict('ACCOUNT_ALREADY_EXISTS', 'Email hoặc số điện thoại đã được dùng');
        }
      }
      const updated = await tx.account.update({
        where: { id: current.id },
        data: {
          ...(dto.fullName !== undefined && { full_name: dto.fullName.trim() }),
          ...(email !== undefined && { email }),
          ...(phone !== undefined && { phone }),
          version: { increment: 1 },
        },
      });
      await this.audit.record({ action: 'PROFILE_UPDATE', entityType: 'Account', entityId: current.id, entityVersion: updated.version });
      const emailChange = email !== undefined && email !== current.email ? { from: current.email, to: email } : null;
      const phoneChange = phone !== undefined && phone !== current.phone ? { from: current.phone, to: phone } : null;
      if (emailChange || phoneChange) await this.security.onContactChanged(tx, { accountId: current.id, email: emailChange, phone: phoneChange, keepFamilyId: familyId });
    });
    return this.get(scope);
  }

  // Sai mật khẩu hiện tại 5 lần liên tiếp thì thu hồi họ phiên (D-25). Không khóa tài khoản để người chiếm
  // phiên không khóa được chủ tài khoản. Kết quả phải cam kết rồi mới ném lỗi, nếu không bộ đếm bị hủy cùng giao dịch.
  async changePassword(scope: AccessScope, familyId: string, dto: ChangePasswordDto): Promise<void> {
    const errors = passwordErrors(dto.newPassword, scope.audience, 'newPassword');
    if (errors.length > 0) throw problems.validation(errors);
    const password_hash = await hashPassword(dto.newPassword);
    const outcome = await this.db.run<'ok' | 'wrong' | 'locked'>(async (tx) => {
      await this.db.lock('account', [scope.accountId]);
      const session = await this.sessions.lockLiveRow(familyId, tx);
      if (!session) return 'locked';
      const current = await tx.account.findUniqueOrThrow({ where: { id: scope.accountId } });
      // Đã đăng nhập thì tài khoản có mật khẩu.
      if (!(await verifyPassword(current.password_hash!, dto.currentPassword))) {
        const failures = session.passwordCheckFailures + 1;
        if (failures >= MAX_PASSWORD_CHECK_FAILURES) {
          await this.sessions.revokeFamily(familyId, tx);
          await this.audit.record({ action: 'PASSWORD_CHANGE_LOCKOUT', entityType: 'Account', entityId: current.id });
          return 'locked';
        }
        await tx.refreshSession.update({ where: { id: session.id }, data: { password_check_failures: failures } });
        return 'wrong';
      }
      await tx.refreshSession.update({ where: { id: session.id }, data: { password_check_failures: 0 } });
      const updated = await tx.account.update({ where: { id: current.id }, data: { password_hash, version: { increment: 1 } } });
      // Giữ phiên hiện tại, thu hồi mọi phiên khác (KH-19).
      await this.sessions.revokeAll(current.id, familyId, tx);
      await this.audit.record({ action: 'PASSWORD_CHANGE', entityType: 'Account', entityId: current.id, entityVersion: updated.version });
      return 'ok';
    });
    if (outcome === 'locked') throw problems.unauthenticated('Phiên đăng nhập không còn hiệu lực');
    if (outcome === 'wrong') {
      throw problems.guardFailed('Mật khẩu hiện tại không đúng', [{ code: 'CURRENT_PASSWORD_INCORRECT', target: 'currentPassword' }]);
    }
  }
}
