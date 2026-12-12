import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database } from '../../platform/database';
import { AuditService } from '../../platform/audit';
import { problems, type ProblemDetail } from '../../platform/problem';
import { QUEUES, QueueService } from '../../platform/queue';
import { Mailer } from '../../platform/mailer';
import { CONSENT_PURPOSES, PolicyService } from '../policy/policy.service';
import type { LoginDto, RegisterDto } from './dto';
import { isValidPhone, normalizeEmail, normalizePhone, parseIdentifier } from './identifiers';
import { hashPassword, passwordErrors, verifyDummy, verifyPassword } from './password';
import { type Principal, PrincipalService } from './principal';
import { PasswordResetService, sha256 } from './password-reset.service';
import { type IssuedSession, SessionService } from './session.service';
import { toMeView } from './me.view';

const FAILS_BEFORE_DELAY = 5;
const FAILS_BEFORE_LOCK = 10;
const LOCK_MS = 15 * 60 * 1000;

type LoginOutcome =
  | { kind: 'ok'; principal: Principal; account: { id: string; email: string | null; phone: string; full_name: string; version: number; status: string } }
  | { kind: 'fail'; error: Error };

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly queue: QueueService,
    private readonly mailer: Mailer,
    private readonly policies: PolicyService,
    private readonly principals: PrincipalService,
    private readonly sessions: SessionService,
    private readonly resets: PasswordResetService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.queue.work<{ identifier: string }>(QUEUES.passwordReset, (data) => this.sendPasswordReset(data.identifier));
    await this.queue.work<{ to: string; subject: string; text: string }>(QUEUES.email, (data) => this.mailer.send(data));
  }

  async register(dto: RegisterDto): Promise<{ id: string; status: string }> {
    const phone = normalizePhone(dto.phone);
    const email = normalizeEmail(dto.email);
    const errors: ProblemDetail[] = [];
    if (!isValidPhone(phone)) errors.push({ field: 'phone', code: 'INVALID_FORMAT' });
    errors.push(...passwordErrors(dto.password, 'customer', 'password'));

    const current = await this.policies.currentVersions(CONSENT_PURPOSES.map((c) => c.purpose));
    const given = new Map(dto.consents.map((c) => [c.purpose, c.versionNo]));
    if (given.size !== dto.consents.length || [...given.keys()].some((p) => !CONSENT_PURPOSES.some((c) => c.purpose === p))) {
      errors.push({ field: 'consents', code: 'INVALID_VALUE' });
    }
    if (CONSENT_PURPOSES.some((c) => c.required && !given.has(c.purpose))) errors.push({ field: 'consents', code: 'REQUIRED' });
    if (errors.length > 0) throw problems.validation(errors);

    const outdated = [...given].filter(([purpose, versionNo]) => current.get(purpose)?.versionNo !== versionNo);
    if (outdated.length > 0) {
      throw problems.guardFailed('Phiên bản điều khoản không còn hiện hành', outdated.map(([purpose]) => ({ code: 'TERMS_VERSION_OUTDATED', target: `consents[${dto.consents.findIndex((c) => c.purpose === purpose)}].versionNo`, purpose })));
    }

    const password_hash = await hashPassword(dto.password);
    return this.db.run(async (tx) => {
      const taken = await tx.account.findFirst({ where: { OR: [{ email }, { phone }] }, select: { id: true } });
      if (taken) throw problems.conflict('ACCOUNT_ALREADY_EXISTS', 'Email hoặc số điện thoại đã được dùng');
      const account = await tx.account.create({
        data: { email, phone, password_hash, full_name: dto.fullName.trim(), customer: { create: {} } },
      });
      for (const [purpose, versionNo] of given) {
        const policyId = current.get(purpose)?.policyId;
        if (policyId) await tx.consentRecord.create({ data: { customer_id: account.id, policy_id: policyId, version_no: versionNo } });
      }
      await this.audit.record({ action: 'REGISTER', entityType: 'Account', entityId: account.id, entityVersion: 1, toState: 'ACTIVE', actorId: account.id });
      return { id: account.id, status: account.status };
    });
  }

  async login(dto: LoginDto): Promise<{ session: IssuedSession | null; body: { accessToken: string | null; aud: string; activeRole: string | null; user: ReturnType<typeof toMeView> } }> {
    const identifier = parseIdentifier(dto.identifier);
    const found = await this.db.prisma.account.findFirst({
      where: identifier.kind === 'email' ? { email: identifier.value } : { phone: identifier.value },
      select: { id: true },
    });
    if (!found) {
      await verifyDummy(dto.password);
      throw problems.unauthenticated('Thông tin đăng nhập không đúng');
    }

    // Kiểm tra, đếm sai và cập nhật trong một giao dịch có khóa dòng để các lần thử song song không né được giới hạn.
    // Kết quả thất bại phải được cam kết rồi mới ném lỗi, nếu không bộ đếm bị hủy cùng giao dịch.
    const outcome = await this.db.run<LoginOutcome>(async (tx) => {
      await this.db.lock('account', [found.id]);
      const a = await tx.account.findUniqueOrThrow({ where: { id: found.id } });
      const now = this.clock.now();
      let failed = a.failed_login_count;
      if (a.locked_until && a.locked_until > now) {
        const wait = (a.locked_until.getTime() - now.getTime()) / 1000;
        return { kind: 'fail', error: failed >= FAILS_BEFORE_LOCK ? problems.accountLocked('Tài khoản bị khóa tạm thời do đăng nhập sai nhiều lần', a.locked_until, wait) : problems.rateLimited('Đăng nhập sai nhiều lần, vui lòng thử lại sau', wait) };
      }
      if (failed >= FAILS_BEFORE_LOCK) failed = 0;

      const principal = await this.principals.load(a.id);
      // Khách tạo tại quầy chưa có mật khẩu: vẫn băm giả để thời gian phản hồi không lộ điều đó.
      const passwordOk = a.password_hash ? await verifyPassword(a.password_hash, dto.password) : (await verifyDummy(dto.password), false);
      const audienceOk = !dto.audience || principal?.audience === dto.audience;
      if (!passwordOk || !audienceOk || !principal) {
        failed += 1;
        let lockedUntil: Date | null = null;
        let error: Error = problems.unauthenticated('Thông tin đăng nhập không đúng');
        if (failed >= FAILS_BEFORE_LOCK) {
          lockedUntil = new Date(now.getTime() + LOCK_MS);
          error = problems.accountLocked('Tài khoản bị khóa tạm thời do đăng nhập sai nhiều lần', lockedUntil);
          if (a.email) await this.queue.send(QUEUES.email, { to: a.email, subject: 'Tài khoản VehicleOps bị khóa tạm', text: 'Tài khoản của bạn bị khóa 15 phút do đăng nhập sai nhiều lần. Nếu không phải bạn, hãy đổi mật khẩu sau khi tài khoản mở lại.' });
          await this.audit.record({ action: 'LOGIN_LOCKED', entityType: 'Account', entityId: a.id, actorId: null });
        } else if (failed >= FAILS_BEFORE_DELAY) {
          lockedUntil = new Date(now.getTime() + 5000 * (failed - FAILS_BEFORE_DELAY + 1));
        }
        await tx.account.update({ where: { id: a.id }, data: { failed_login_count: failed, locked_until: lockedUntil } });
        return { kind: 'fail', error };
      }
      if (a.status !== 'ACTIVE') return { kind: 'fail', error: problems.accountLocked('Tài khoản đã bị khóa, vui lòng liên hệ cơ sở') };

      await tx.account.update({ where: { id: a.id }, data: { failed_login_count: 0, locked_until: null, last_login_at: now } });
      return { kind: 'ok', principal, account: a };
    });
    if (outcome.kind === 'fail') throw outcome.error;

    const { principal, account } = outcome;
    const user = toMeView(account, principal, principal.roles[0] ?? null, this.branchIdsOf(principal));
    // UC-02 4b: tài khoản nội bộ chưa có vai trò hoặc chi nhánh dùng được thì không cấp phiên.
    if (principal.roles.length === 0) {
      return { session: null, body: { accessToken: null, aud: principal.audience, activeRole: null, user } };
    }
    const activeRole = principal.roles[0] ?? null;
    const session = await this.sessions.issue(principal.accountId, principal.audience, activeRole);
    return { session, body: { accessToken: session.accessToken, aud: principal.audience, activeRole, user } };
  }

  private branchIdsOf(principal: Principal): string[] {
    return [...new Set(Object.values(principal.roleBranches).flat())];
  }

  async refresh(token: string): Promise<{ session: IssuedSession; body: { accessToken: string; aud: string; activeRole: string | null } }> {
    const rotated = await this.sessions.rotate(token);
    return { session: rotated.session, body: { accessToken: rotated.session.accessToken, aud: rotated.aud, activeRole: rotated.activeRole } };
  }

  async logout(refreshToken: string | undefined, accessFamily: string | null): Promise<void> {
    const families = new Set<string>();
    if (accessFamily) families.add(accessFamily);
    if (refreshToken) {
      const family = await this.sessions.familyOfRefreshToken(refreshToken);
      if (family) families.add(family);
    }
    for (const family of families) await this.sessions.revokeFamily(family);
  }

  // Luôn trả cùng một kết quả dù tài khoản có tồn tại hay không: việc tra cứu và gửi thư nằm trong tác vụ nền.
  async requestPasswordReset(identifier: string): Promise<void> {
    await this.queue.send(QUEUES.passwordReset, { identifier }, { singletonKey: sha256(identifier.trim().toLowerCase()), singletonSeconds: 60 });
  }

  // Chỉ tài khoản khách tự khôi phục; tài khoản nội bộ do IT Admin hỗ trợ (UC-02 3c).
  private async sendPasswordReset(rawIdentifier: string): Promise<void> {
    const id = parseIdentifier(rawIdentifier);
    const account = await this.db.prisma.account.findFirst({
      where: { ...(id.kind === 'email' ? { email: id.value } : { phone: id.value }), customer: { isNot: null }, status: 'ACTIVE' },
      select: { id: true, email: true },
    });
    if (!account?.email) return;
    await this.resets.issue({ id: account.id, email: account.email }, 'customer');
  }

  async confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    const row = await this.db.prisma.passwordResetToken.findUnique({ where: { token_hash: sha256(token) }, include: { account: { include: { customer: true } } } });
    const invalid = !row || row.used_at || row.expires_at <= this.clock.now();
    if (invalid) throw problems.validation([{ field: 'token', code: 'INVALID_OR_EXPIRED' }], 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn');
    const errors = passwordErrors(newPassword, row.account.customer ? 'customer' : 'internal', 'newPassword');
    if (errors.length > 0) throw problems.validation(errors);
    const password_hash = await hashPassword(newPassword);
    await this.db.run(async (tx) => {
      await this.db.lock('account', [row.account_id]);
      const used = await tx.passwordResetToken.updateMany({ where: { id: row.id, used_at: null }, data: { used_at: this.clock.now() } });
      if (used.count === 0) throw problems.validation([{ field: 'token', code: 'INVALID_OR_EXPIRED' }]);
      await tx.account.update({ where: { id: row.account_id }, data: { password_hash, version: { increment: 1 }, failed_login_count: 0, locked_until: null } });
      await this.sessions.revokeAll(row.account_id, undefined, tx);
      await this.audit.record({ action: 'PASSWORD_RESET', entityType: 'Account', entityId: row.account_id, actorId: row.account_id });
    });
  }
}
