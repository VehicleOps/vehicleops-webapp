import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, cookieHeader, login, ownerQuery, PASSWORD, refreshCookieOf, resetData, startApp, type Started } from './helpers';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { await resetData(t); });

const fields = (res: { body: { errors?: { field?: string; code: string }[] } }) => res.body.errors?.map((e) => `${e.field}:${e.code}`) ?? [];

describe('đăng nhập', () => {
  it('khách đăng nhập được, cookie refresh httpOnly, Strict, giới hạn Path', async () => {
    const res = await login(t, 'kh1', 'customer');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900, aud: 'customer', activeRole: 'CUSTOMER', user: { roles: ['CUSTOMER'], displayName: 'Lê Thảo' } });
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    const cookie = refreshCookieOf(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('sai mật khẩu, sai audience và tài khoản lạ cùng trả 401 chung', async () => {
    const wrong = await login(t, 'kh1', undefined, 'sai-mat-khau-1');
    const aud = await login(t, 'kh1', 'internal');
    const unknown = await t.http().post('/api/v1/auth/login').send({ identifier: 'khong-ton-tai@x.vn', password: PASSWORD });
    for (const r of [wrong, aud, unknown]) {
      expect(r.status).toBe(401);
      expect(r.body.code).toBe('UNAUTHENTICATED');
    }
    expect(wrong.body.detail).toBe(unknown.body.detail);
  });

  it('đăng nhập bằng số điện thoại, bỏ khoảng trắng và +84', async () => {
    const res = await t.http().post('/api/v1/auth/login').send({ identifier: '+84 900 000 001', password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('AC-26: sai 5 lần phải chờ (429 kèm Retry-After), sai 10 lần khóa 15 phút và gửi email', async () => {
    for (let i = 0; i < 5; i++) expect((await login(t, 'kh1', undefined, 'sai-sai-sai-1')).status).toBe(401);
    const waiting = await login(t, 'kh1');
    expect(waiting.status).toBe(429);
    expect(Number(waiting.headers['retry-after'])).toBeGreaterThan(0);

    for (let i = 0; i < 4; i++) {
      t.clock.advance(1);
      expect((await login(t, 'kh1', undefined, 'sai-sai-sai-1')).status).toBe(401);
    }
    t.clock.advance(1);
    const locked = await login(t, 'kh1', undefined, 'sai-sai-sai-1');
    expect(locked.status).toBe(403);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
    expect(new Date(locked.body.lockedUntil as string).getTime()).toBeGreaterThan(t.clock.now().getTime());
    expect((await login(t, 'kh1')).status).toBe(403);

    t.clock.advance(16);
    expect((await login(t, 'kh1')).status).toBe(200);
    await expect.poll(() => t.mailer.sent.filter((m) => m.to === 'kh1@vehicleops.local' && m.subject.includes('khóa')).length, { timeout: 20_000 }).toBe(1);
  });

  it('12 lần thử sai song song: chỉ 5 lần được xét, các lần còn lại bị chặn 429', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => login(t, 'kh2', undefined, 'sai-sai-sai-1')));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(7);
    const [row] = await ownerQuery<{ failed_login_count: number }>(`SELECT failed_login_count FROM account WHERE email = 'kh2@vehicleops.local'`);
    expect(row!.failed_login_count).toBe(5);
  });

  it('tài khoản bị khóa: đúng mật khẩu vẫn 403 ACCOUNT_LOCKED, không có lockedUntil', async () => {
    await ownerQuery(`UPDATE account SET status = 'LOCKED' WHERE email = 'kh1@vehicleops.local'`);
    const res = await login(t, 'kh1');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_LOCKED');
    expect(res.body.lockedUntil).toBeUndefined();
  });

  it('nội bộ chưa có vai trò thì không cấp phiên (UC-02 4b)', async () => {
    await ownerQuery(`UPDATE role_assignment SET revoked_at = now() WHERE staff_id = (SELECT id FROM account WHERE email = 'nvvh-q3@vehicleops.local')`);
    const res = await login(t, 'nvvh-q3', 'internal');
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeNull();
    expect(res.body.user.roles).toEqual([]);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('D-21: không tạo refresh_session; sau khi được gán lại vai trò thì đăng nhập có phiên', async () => {
    await ownerQuery(`UPDATE role_assignment SET revoked_at = now() WHERE staff_id = (SELECT id FROM account WHERE email = 'nvvh-q3@vehicleops.local')`);
    const none = await login(t, 'nvvh-q3', 'internal');
    expect(none.body.accessToken).toBeNull();
    expect(await ownerQuery(`SELECT 1 FROM refresh_session WHERE account_id = $1`, [none.body.user.id])).toHaveLength(0);
    await ownerQuery(`INSERT INTO role_assignment (staff_id, role_id, branch_id)
      SELECT a.id, r.id, b.id FROM account a, role r, branch b WHERE a.email = 'nvvh-q3@vehicleops.local' AND r.name = 'NVVH' AND b.name = 'Chi nhánh Quận 3'`);
    const again = await login(t, 'nvvh-q3', 'internal');
    expect(again.body.accessToken).toBeTruthy();
    expect(again.body.user.roles).toEqual(['NVVH']);
    expect(refreshCookieOf(again)).toMatch(/refresh_token=/);
  });

  it('BR-S38: tổ hợp vai trò sai thì không có vai trò dùng được', async () => {
    await ownerQuery(`INSERT INTO role_assignment (staff_id, role_id, branch_id)
      SELECT a.id, r.id, b.id FROM account a, role r, branch b WHERE a.email = 'it1@vehicleops.local' AND r.name = 'NVVH' AND b.name = 'Chi nhánh Quận 1'`);
    const res = await login(t, 'it1', 'internal');
    expect(res.body.accessToken).toBeNull();
    expect(res.body.user.roles).toEqual([]);
  });

  it('kiêm nhiệm: roles theo thứ tự ưu tiên và yêu cầu chọn phân hệ', async () => {
    const res = await login(t, 'gd-rom', 'internal');
    expect(res.body.user).toMatchObject({ roles: ['GIAM_DOC', 'ROM'], requiresRoleSelection: true });
    expect(res.body.activeRole).toBe('GIAM_DOC');
  });
});

describe('phiên và refresh', () => {
  it('refresh xoay vòng; dùng lại token cũ thu hồi cả họ, access token mất hiệu lực ngay', async () => {
    const first = await login(t, 'kh1', 'customer');
    const c1 = cookieHeader(refreshCookieOf(first));
    const second = await t.http().post('/api/v1/auth/refresh').set('Cookie', c1);
    expect(second.status).toBe(200);
    const c2 = cookieHeader(refreshCookieOf(second));
    expect(c2).not.toBe(c1);
    const access2 = `Bearer ${second.body.accessToken as string}`;
    expect((await t.http().get('/api/v1/me').set('Authorization', access2)).status).toBe(200);

    const reuse = await t.http().post('/api/v1/auth/refresh').set('Cookie', c1);
    expect(reuse.status).toBe(401);
    expect(String(reuse.headers['set-cookie'])).toMatch(/refresh_token=;/);
    expect((await t.http().post('/api/v1/auth/refresh').set('Cookie', c2)).status).toBe(401);
    expect((await t.http().get('/api/v1/me').set('Authorization', access2)).status).toBe(401);
  });

  it('refresh không cookie hoặc Origin lạ bị từ chối', async () => {
    expect((await t.http().post('/api/v1/auth/refresh')).status).toBe(401);
    const first = await login(t, 'kh1', 'customer');
    const res = await t.http().post('/api/v1/auth/refresh').set('Origin', 'https://evil.example').set('Cookie', cookieHeader(refreshCookieOf(first)));
    expect(res.status).toBe(403);
  });

  it('refresh token nội bộ hết hạn sau 12 giờ', async () => {
    const res = await login(t, 'nvvh-q1', 'internal');
    t.clock.advance(12 * 60 + 1);
    expect((await t.http().post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshCookieOf(res)))).status).toBe(401);
  });

  it('access token hết hạn sau 15 phút: 401 kèm reason TOKEN_EXPIRED', async () => {
    const auth = await bearer(t, 'kh1');
    t.clock.advance(16);
    const res = await t.http().get('/api/v1/me').set('Authorization', auth);
    expect(res.status).toBe(401);
    expect(res.body.reason).toBe('TOKEN_EXPIRED');
  });

  it('đăng xuất thu hồi họ token, access token vô hiệu ngay, xóa bộ nhớ đệm', async () => {
    const res = await login(t, 'kh1', 'customer');
    const auth = `Bearer ${res.body.accessToken as string}`;
    const out = await t.http().post('/api/v1/auth/logout').set('Authorization', auth).set('Cookie', cookieHeader(refreshCookieOf(res)));
    expect(out.status).toBe(204);
    expect(out.headers['clear-site-data']).toBe('"cache"');
    expect((await t.http().get('/api/v1/me').set('Authorization', auth)).status).toBe(401);
    expect((await t.http().post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshCookieOf(res)))).status).toBe(401);
  });

  it('T-24: khóa tài khoản khi phiên còn hạn thì yêu cầu kế tiếp bị 401', async () => {
    const auth = await bearer(t, 'kh1');
    await ownerQuery(`UPDATE account SET status = 'LOCKED' WHERE email = 'kh1@vehicleops.local'`);
    expect((await t.http().get('/api/v1/me').set('Authorization', auth)).status).toBe(401);
  });

  it('thiếu hoặc sai token bị từ chối', async () => {
    expect((await t.http().get('/api/v1/me')).status).toBe(401);
    expect((await t.http().get('/api/v1/me').set('Authorization', 'Bearer abc.def.ghi')).status).toBe(401);
  });
});

describe('đăng ký', () => {
  const consents = [{ purpose: 'SERVICE_PROCESSING', versionNo: 1 }, { purpose: 'IDENTITY_DOCUMENTS', versionNo: 1 }];
  const body = { fullName: 'Vũ Hà', phone: '0912345678', email: 'Vu.Ha@Example.com', password: 'mat-khau-dai-du', consents };
  const post = (b: object) => t.http().post('/api/v1/auth/register').send(b);

  it('tạo tài khoản khách, ghi sự đồng ý đã chọn, chuẩn hóa email', async () => {
    const res = await post(body);
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('ACTIVE');
    expect(res.headers.location).toBe('/api/v1/me');
    const [row] = await ownerQuery<{ email: string; n: number }>(`SELECT a.email, (SELECT count(*)::int FROM consent_record c WHERE c.customer_id = a.id) AS n FROM account a WHERE a.id = $1`, [res.body.id]);
    expect(row).toEqual({ email: 'vu.ha@example.com', n: 2 });
    expect((await t.http().post('/api/v1/auth/login').send({ identifier: '0912345678', password: body.password })).status).toBe(200);
  });

  it('không đồng ý mặc định: thiếu mục đích bắt buộc thì 400', async () => {
    const res = await post({ ...body, consents: [consents[0]] });
    expect(res.status).toBe(400);
    expect(fields(res)).toContain('consents:REQUIRED');
  });

  it('D-20: đăng ký đúng phiên bản hiện hành lấy từ consentDocuments thì 201', async () => {
    const current = (await t.http().get('/api/v1/terms-versions/current')).body.consentDocuments as { purpose: string; versionNo: number; required: boolean }[];
    const res = await post({ ...body, consents: current.filter((d) => d.required).map((d) => ({ purpose: d.purpose, versionNo: d.versionNo })) });
    expect(res.status).toBe(201);
  });

  it('phiên bản đồng ý không còn hiện hành thì 422 TERMS_VERSION_OUTDATED', async () => {
    const res = await post({ ...body, consents: [consents[0], { purpose: 'IDENTITY_DOCUMENTS', versionNo: 7 }] });
    expect(res.status).toBe(422);
    expect(res.body.errors[0]).toMatchObject({ code: 'TERMS_VERSION_OUTDATED', target: 'consents[1].versionNo' });
  });

  it('AC-26: mật khẩu ngắn hoặc phổ biến bị từ chối, không cần tổ hợp ký tự', async () => {
    expect(fields(await post({ ...body, password: 'abc1234' }))).toContain('password:TOO_SHORT');
    expect(fields(await post({ ...body, password: 'password123' }))).toContain('password:TOO_COMMON');
    expect((await post({ ...body, password: 'chỉ chữ thường dài' })).status).toBe(201);
  });

  it('email hoặc điện thoại đã dùng thì 409; dữ liệu sai và trường lạ thì 400 theo trường, không có message', async () => {
    expect((await post({ ...body, email: 'kh1@vehicleops.local' })).status).toBe(409);
    expect((await post({ ...body, phone: '0900000001' })).body.code).toBe('ACCOUNT_ALREADY_EXISTS');
    const bad = await post({ fullName: 'A', phone: '12', email: 'x', password: '', consents: [], isAdmin: true });
    expect(bad.status).toBe(400);
    expect(fields(bad)).toEqual(expect.arrayContaining(['fullName:TOO_SHORT', 'phone:INVALID_FORMAT', 'email:INVALID_FORMAT', 'password:REQUIRED', 'isAdmin:INVALID_VALUE']));
    expect(bad.body.errors.every((e: Record<string, unknown>) => !('message' in e))).toBe(true);
  });

  it('GET /terms-versions/current công khai, kèm phiên bản từng mục đích', async () => {
    const res = await t.http().get('/api/v1/terms-versions/current');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: 'RENTAL_TERMS', version: '1', status: 'CURRENT' });
    expect(res.body.consentDocuments.map((d: { purpose: string; required: boolean }) => `${d.purpose}:${d.required}`)).toEqual([
      'SERVICE_PROCESSING:true', 'IDENTITY_DOCUMENTS:true', 'MARKETING:false', 'AI_PERSONALIZATION:false',
    ]);
  });
});

describe('đặt lại mật khẩu', () => {
  it('luôn 202; chỉ gửi thư cho khách; token dùng một lần; thu hồi phiên cũ', async () => {
    for (const identifier of ['khong-co@x.vn', 'nvvh-q1@vehicleops.local', 'kh1@vehicleops.local']) {
      expect((await t.http().post('/api/v1/auth/password-reset').send({ identifier })).status).toBe(202);
    }
    await expect.poll(() => t.mailer.sent.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
    expect(t.mailer.sent.map((m) => m.to)).toEqual(['kh1@vehicleops.local']);

    const { token } = (await t.http().get('/demo/password-reset-token').query({ email: 'kh1@vehicleops.local' })).body as { token: string };
    const old = await login(t, 'kh1', 'customer');
    expect((await t.http().post('/api/v1/auth/password-reset/confirm').send({ token, newPassword: 'abc' })).status).toBe(400);
    expect((await t.http().post('/api/v1/auth/password-reset/confirm').send({ token, newPassword: 'mat-khau-moi-123' })).status).toBe(204);
    const reuse = await t.http().post('/api/v1/auth/password-reset/confirm').send({ token, newPassword: 'mat-khau-moi-456' });
    expect(reuse.status).toBe(400);
    expect(fields(reuse)).toContain('token:INVALID_OR_EXPIRED');
    expect((await t.http().get('/api/v1/me').set('Authorization', `Bearer ${old.body.accessToken as string}`)).status).toBe(401);
    expect((await login(t, 'kh1')).status).toBe(401);
    expect((await login(t, 'kh1', undefined, 'mat-khau-moi-123')).status).toBe(200);
  });

  it('token hết hạn sau 30 phút', async () => {
    await t.http().post('/api/v1/auth/password-reset').send({ identifier: 'kh2@vehicleops.local' });
    await expect.poll(() => t.mailer.sent.length, { timeout: 30_000 }).toBe(1);
    const { token } = (await t.http().get('/demo/password-reset-token').query({ email: 'kh2@vehicleops.local' })).body as { token: string };
    t.clock.advance(31);
    expect((await t.http().post('/api/v1/auth/password-reset/confirm').send({ token, newPassword: 'mat-khau-moi-123' })).status).toBe(400);
  });
});

describe('switch-role', () => {
  it('đổi phân hệ đang dùng và giữ khi refresh', async () => {
    const res = await login(t, 'rom-nvvh', 'internal');
    expect(res.body.user.roles).toEqual(['ROM', 'NVVH']);
    const auth = `Bearer ${res.body.accessToken as string}`;
    const sw = await t.http().post('/api/v1/auth/switch-role').set('Authorization', auth).send({ role: 'NVVH' });
    expect(sw.status).toBe(200);
    expect(sw.body).toEqual({ activeRole: 'NVVH', roles: ['ROM', 'NVVH'], aud: 'internal' });
    expect((await t.http().get('/api/v1/me').set('Authorization', auth)).body.role).toBe('NVVH');
    const refreshed = await t.http().post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshCookieOf(res)));
    expect(refreshed.body.activeRole).toBe('NVVH');
  });

  it('vai trò không được gán thì 403 ROLE_NOT_ASSIGNED; khách không dùng được', async () => {
    const res = await t.http().post('/api/v1/auth/switch-role').set('Authorization', await bearer(t, 'nvvh-q1')).send({ role: 'ROM' });
    expect(res.status).toBe(403);
    expect(res.body.errors).toEqual([{ code: 'ROLE_NOT_ASSIGNED' }]);
    expect((await t.http().post('/api/v1/auth/switch-role').set('Authorization', await bearer(t, 'kh1')).send({ role: 'CUSTOMER' })).status).toBe(403);
  });
});
