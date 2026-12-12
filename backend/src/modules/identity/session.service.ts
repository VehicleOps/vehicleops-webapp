import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { problems } from '../../platform/problem';
import type { ApiRole } from '../../platform/access/roles';

export const ACCESS_TTL_S = 900;

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  refreshMaxAgeS: number;
  familyId: string;
}

export interface AccessClaims {
  sub: string;
  aud: 'customer' | 'internal';
  sid: string;
}

const sha256 = (v: string): string => createHash('sha256').update(v).digest('hex');

@Injectable()
export class SessionService {
  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly jwt: JwtService,
  ) {}

  private ttlMs(aud: 'customer' | 'internal'): number {
    return this.config.refreshTtlHours[aud] * 3600 * 1000;
  }

  signAccess(accountId: string, aud: 'customer' | 'internal', familyId: string): string {
    const iat = Math.floor(this.clock.now().getTime() / 1000);
    return this.jwt.sign({ sub: accountId, sid: familyId, iat }, { expiresIn: ACCESS_TTL_S, issuer: this.config.jwtIssuer, audience: aud });
  }

  verifyAccess(token: string): AccessClaims {
    try {
      return this.jwt.verify<AccessClaims>(token, {
        algorithms: ['HS256'],
        issuer: this.config.jwtIssuer,
        audience: ['customer', 'internal'],
        clockTimestamp: Math.floor(this.clock.now().getTime() / 1000),
      });
    } catch (error) {
      if (error instanceof TokenExpiredError) throw problems.unauthenticated('Access token đã hết hạn', { reason: 'TOKEN_EXPIRED' });
      throw problems.unauthenticated('Thiếu token hoặc token không hợp lệ');
    }
  }

  async issue(accountId: string, aud: 'customer' | 'internal', activeRole: ApiRole | null, familyId: string = randomUUID()): Promise<IssuedSession> {
    const refreshToken = randomBytes(32).toString('base64url');
    await this.db.client.refreshSession.create({
      data: {
        account_id: accountId,
        family_id: familyId,
        token_hash: sha256(refreshToken),
        aud,
        active_role: activeRole,
        created_at: this.clock.now(),
        expires_at: new Date(this.clock.now().getTime() + this.ttlMs(aud)),
      },
    });
    return { accessToken: this.signAccess(accountId, aud, familyId), refreshToken, refreshMaxAgeS: this.ttlMs(aud) / 1000, familyId };
  }

  // Phiên còn sống nếu họ token có dòng chưa thu hồi, chưa bị thay và chưa hết hạn (D-07: kiểm mỗi yêu cầu, không cache).
  async findLive(familyId: string): Promise<{ activeRole: string | null } | null> {
    const row = await this.db.client.refreshSession.findFirst({
      where: { family_id: familyId, revoked_at: null, replaced_by: null, expires_at: { gt: this.clock.now() } },
      select: { active_role: true },
    });
    return row ? { activeRole: row.active_role } : null;
  }

  async revokeFamily(familyId: string, tx: Tx = this.db.client): Promise<void> {
    await tx.refreshSession.updateMany({ where: { family_id: familyId, revoked_at: null }, data: { revoked_at: this.clock.now() } });
  }

  // Trả số họ phiên (thiết bị đăng nhập) bị thu hồi, đúng nghĩa `sessionsRevoked` của API.
  async revokeAll(accountId: string, exceptFamilyId?: string, tx: Tx = this.db.client): Promise<number> {
    const where = { account_id: accountId, revoked_at: null, ...(exceptFamilyId && { NOT: { family_id: exceptFamilyId } }) };
    const families = await tx.refreshSession.findMany({ where: { ...where, replaced_by: null }, select: { family_id: true }, distinct: ['family_id'] });
    await tx.refreshSession.updateMany({ where, data: { revoked_at: this.clock.now() } });
    return families.length;
  }

  // Khóa dòng phiên còn sống của họ để bộ đếm sai mật khẩu không bị né bằng các yêu cầu song song (D-25).
  async lockLiveRow(familyId: string, tx: Tx): Promise<{ id: string; passwordCheckFailures: number } | null> {
    const rows = await tx.$queryRaw<{ id: string; password_check_failures: number }[]>`
      SELECT id, password_check_failures FROM refresh_session
      WHERE family_id = ${familyId}::uuid AND revoked_at IS NULL AND replaced_by IS NULL FOR UPDATE`;
    const row = rows[0];
    return row ? { id: row.id, passwordCheckFailures: row.password_check_failures } : null;
  }

  async setActiveRole(familyId: string, role: ApiRole): Promise<void> {
    await this.db.client.refreshSession.updateMany({ where: { family_id: familyId, revoked_at: null }, data: { active_role: role } });
  }

  async familyOfRefreshToken(token: string): Promise<string | null> {
    const row = await this.db.client.refreshSession.findUnique({ where: { token_hash: sha256(token) }, select: { family_id: true } });
    return row?.family_id ?? null;
  }

  // Xoay vòng: mỗi refresh token dùng một lần. Dùng lại token đã thay hoặc đã thu hồi là dấu hiệu bị đánh cắp,
  // nên thu hồi cả họ (docs/backend/06 mục 1). Không có thời gian châm chước: hai yêu cầu refresh đồng thời
  // của cùng một cookie sẽ làm yêu cầu sau thất bại.
  async rotate(token: string): Promise<{ session: IssuedSession; accountId: string; aud: 'customer' | 'internal'; activeRole: string | null }> {
    type Outcome =
      | { ok: true; session: IssuedSession; accountId: string; aud: 'customer' | 'internal'; activeRole: string | null }
      | { ok: false; reason: string };
    const outcome = await this.db.run<Outcome>(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string; account_id: string; family_id: string; aud: string; active_role: string | null; expires_at: Date; revoked_at: Date | null; replaced_by: string | null; password_check_failures: number; status: string }[]>`
        SELECT s.id, s.account_id, s.family_id, s.aud, s.active_role, s.expires_at, s.revoked_at, s.replaced_by, s.password_check_failures, a.status
        FROM refresh_session s JOIN account a ON a.id = s.account_id
        WHERE s.token_hash = ${sha256(token)} FOR UPDATE OF s`;
      const row = rows[0];
      if (!row) return { ok: false, reason: 'unknown' };
      const now = this.clock.now();
      if (row.revoked_at || row.replaced_by) {
        await this.revokeFamily(row.family_id, tx);
        return { ok: false, reason: 'reuse' };
      }
      if (row.expires_at <= now) return { ok: false, reason: 'expired' };
      if (row.status !== 'ACTIVE') {
        await this.revokeFamily(row.family_id, tx);
        return { ok: false, reason: 'locked' };
      }
      const aud = row.aud as 'customer' | 'internal';
      const next = randomBytes(32).toString('base64url');
      const created = await tx.refreshSession.create({
        data: { account_id: row.account_id, family_id: row.family_id, token_hash: sha256(next), aud, active_role: row.active_role, password_check_failures: row.password_check_failures, created_at: now, expires_at: new Date(now.getTime() + this.ttlMs(aud)) },
      });
      await tx.refreshSession.update({ where: { id: row.id }, data: { replaced_by: created.id } });
      return {
        ok: true,
        session: { accessToken: this.signAccess(row.account_id, aud, row.family_id), refreshToken: next, refreshMaxAgeS: this.ttlMs(aud) / 1000, familyId: row.family_id },
        accountId: row.account_id,
        aud,
        activeRole: row.active_role,
      };
    });
    if (!outcome.ok) throw problems.unauthenticated('Phiên đăng nhập đã hết hạn');
    return outcome;
  }
}
