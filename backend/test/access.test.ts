import { Controller, Get, Module, Param, Post } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Audience, Roles, Scope } from '../src/platform/access/decorators';
import { abilityFor, asSubject, branchFilter, canAccessBranch, type AccessScope } from '../src/platform/access/scope';
import { Database } from '../src/platform/database';
import { problems } from '../src/platform/problem';
import { bearer, login, ownerQuery, resetData, startApp, type Started } from './helpers';

// Tài nguyên mẫu chỉ có trong test: dùng đường dẫn thật của guard, ability và giao dịch.
@Controller('test')
class SampleController {
  constructor(private readonly db: Database) {}

  @Get('accounts/:id')
  async account(@Param('id') id: string, @Scope() scope: AccessScope) {
    const account = await this.db.client.account.findUnique({ where: { id }, select: { id: true, full_name: true } });
    if (!account) throw problems.notFound('Không có tài khoản');
    if (!abilityFor(scope).can('read', asSubject('Account', account))) throw problems.forbidden('Không có quyền xem tài khoản này');
    return account;
  }

  @Get('scope')
  scope(@Scope() scope: AccessScope) {
    return scope;
  }

  @Get('it-only') @Roles('IT_ADMIN')
  itOnly() {
    return { ok: true };
  }

  @Get('customer-only') @Audience('customer')
  customerOnly() {
    return { ok: true };
  }

  @Get('actor-setting')
  actorSetting() {
    return this.db.run(async (tx) => {
      const [row] = await tx.$queryRaw<{ v: string }[]>`SELECT current_setting('app.staff_id', true) AS v`;
      return { staffId: row?.v };
    });
  }

  @Post('rollback')
  async rollback() {
    await this.db.run(async (tx) => {
      await tx.policy.create({ data: { title: 'sẽ bị hủy', policy_type: 'X' } });
      throw new Error('hủy giao dịch');
    }).catch(() => undefined);
    return { n: await this.db.prisma.policy.count({ where: { policy_type: 'X' } }) };
  }

  @Post('lock-order')
  async lockOrder() {
    return this.db.run(async () => {
      await this.db.lock('payment', ['00000000-0000-0000-0000-000000000001']);
      try {
        await this.db.lock('account', ['00000000-0000-0000-0000-000000000001']);
        return { rejected: false };
      } catch {
        return { rejected: true };
      }
    });
  }
}

@Module({ controllers: [SampleController] })
class SampleModule {}

let t: Started;
beforeAll(async () => { t = await startApp([SampleModule]); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { await resetData(t); });

const idOf = async (email: string) => (await ownerQuery<{ id: string }>(`SELECT id FROM account WHERE email = $1`, [`${email}@vehicleops.local`]))[0]!.id;

describe('phân quyền', () => {
  it('T-10: khách xem tài khoản của mình được, của khách khác thì 403', async () => {
    const auth = await bearer(t, 'kh1');
    expect((await t.http().get(`/api/v1/test/accounts/${await idOf('kh1')}`).set('Authorization', auth)).status).toBe(200);
    const other = await t.http().get(`/api/v1/test/accounts/${await idOf('kh2')}`).set('Authorization', auth);
    expect(other.status).toBe(403);
    expect(other.body.code).toBe('FORBIDDEN');
  });

  it('thiếu token thì 401; route có @Roles chỉ cho đúng vai trò đang dùng', async () => {
    expect((await t.http().get('/api/v1/test/it-only')).status).toBe(401);
    expect((await t.http().get('/api/v1/test/it-only').set('Authorization', await bearer(t, 'nvvh-q1'))).status).toBe(403);
    expect((await t.http().get('/api/v1/test/it-only').set('Authorization', await bearer(t, 'it1'))).status).toBe(200);
  });

  it('audience: token nội bộ không dùng được route của khách', async () => {
    expect((await t.http().get('/api/v1/test/customer-only').set('Authorization', await bearer(t, 'rom1'))).status).toBe(403);
    expect((await t.http().get('/api/v1/test/customer-only').set('Authorization', await bearer(t, 'kh1'))).status).toBe(200);
  });

  it('NFR-01, D-23: NVVH và ROM chỉ có chi nhánh của mình; Giám đốc, IT Admin có mọi chi nhánh', async () => {
    const scopeOf = async (who: string) => (await t.http().get('/api/v1/test/scope').set('Authorization', await bearer(t, who))).body as AccessScope;
    const nv = await scopeOf('nvvh-q1');
    expect(nv).toMatchObject({ activeRole: 'NVVH', allBranches: false, audience: 'internal' });
    expect(nv.branchIds).toHaveLength(1);
    const rom = await scopeOf('rom1');
    expect(rom).toMatchObject({ activeRole: 'ROM', allBranches: false });
    expect(rom.branchIds).toHaveLength(2);
    for (const who of ['gd1', 'it1']) expect((await scopeOf(who)).allBranches).toBe(true);
    expect(((await t.http().get('/api/v1/test/scope').set('Authorization', await bearer(t, 'kh1'))).body as AccessScope).customerId).toBe(await idOf('kh1'));
  });

  it('ROM của Quận 1 bị chặn ở chi nhánh khác; phạm vi ROM trùng các chi nhánh có người đó làm quản lý', async () => {
    const [td] = await ownerQuery<{ id: string }>(`SELECT id FROM branch WHERE name = 'Chi nhánh Thủ Đức'`);
    const rom = (await t.http().get('/api/v1/test/scope').set('Authorization', await bearer(t, 'rom1'))).body as AccessScope;
    expect(canAccessBranch(rom, td!.id)).toBe(false);
    expect(branchFilter(rom)).toEqual({ in: rom.branchIds });
    const managed = await ownerQuery<{ branch_id: string }>(`SELECT ra.branch_id FROM role_assignment ra JOIN role r ON r.id = ra.role_id
      WHERE r.name = 'BRANCH_MANAGER' AND ra.revoked_at IS NULL AND ra.staff_id = $1`, [await idOf('rom1')]);
    expect([...rom.branchIds].sort()).toEqual(managed.map((m) => m.branch_id).sort());
  });

  it('kiêm nhiệm: quyền tính theo vai trò đang dùng, NVVH của ROM kiêm chỉ có chi nhánh NVVH', async () => {
    const res = await login(t, 'rom-nvvh', 'internal');
    const auth = `Bearer ${res.body.accessToken as string}`;
    expect(((await t.http().get('/api/v1/test/scope').set('Authorization', auth)).body as AccessScope).allBranches).toBe(false);
    await t.http().post('/api/v1/auth/switch-role').set('Authorization', auth).send({ role: 'NVVH' });
    const nv = (await t.http().get('/api/v1/test/scope').set('Authorization', auth)).body as AccessScope;
    expect(nv).toMatchObject({ activeRole: 'NVVH', allBranches: false });
    expect(nv.branchIds).toHaveLength(1);
    expect((await t.http().get('/api/v1/test/it-only').set('Authorization', auth)).status).toBe(403);
  });
});

describe('giao dịch', () => {
  it('đặt app.staff_id cho trigger của nhóm theo người thao tác', async () => {
    const res = await t.http().get('/api/v1/test/actor-setting').set('Authorization', await bearer(t, 'gd1'));
    expect(res.body.staffId).toBe(await idOf('gd1'));
  });

  it('lỗi giữa chừng thì hủy toàn bộ giao dịch', async () => {
    const res = await t.http().post('/api/v1/test/rollback').set('Authorization', await bearer(t, 'kh1'));
    expect(res.body.n).toBe(0);
  });

  it('khóa dòng sai thứ tự toàn cục bị từ chối', async () => {
    const res = await t.http().post('/api/v1/test/lock-order').set('Authorization', await bearer(t, 'kh1'));
    expect(res.body).toEqual({ rejected: true });
  });

  it('health: CSDL và hàng đợi sẵn sàng', async () => {
    const res = await t.http().get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
