import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { appQuery, bearer, cookieHeader, login, ownerQuery, PASSWORD, refreshCookieOf, resetData, startApp, type Started } from './helpers';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { await resetData(t); });

describe('GET, PATCH /me (OCC, ETag, idempotency)', () => {
  it('GET trả ETag "v<version>"', async () => {
    const res = await t.http().get('/api/v1/me').set('Authorization', await bearer(t, 'kh1'));
    expect(res.status).toBe(200);
    expect(res.headers.etag).toBe('"v1"');
    expect(res.body).toMatchObject({ role: 'CUSTOMER', aud: 'customer', email: 'kh1@vehicleops.local', branchIds: [], version: 1 });
  });

  it('T-08, T-09: thiếu If-Match 428, If-Match cũ 412, đúng thì tăng version', async () => {
    const auth = await bearer(t, 'kh1');
    const patch = (ifMatch?: string) => {
      const r = t.http().patch('/api/v1/me').set('Authorization', auth);
      return (ifMatch ? r.set('If-Match', ifMatch) : r).send({ fullName: 'Lê Thảo B' });
    };
    expect((await patch()).status).toBe(428);
    expect((await patch('"v9"')).status).toBe(412);
    const ok = await patch('"v1"');
    expect(ok.status).toBe(200);
    expect(ok.headers.etag).toBe('"v2"');
    expect(ok.body).toMatchObject({ displayName: 'Lê Thảo B', version: 2 });
    expect((await patch('"v1"')).status).toBe(412);
  });

  it('hai lần sửa cùng ETag: một thành công, một 412 (không lost update)', async () => {
    const auth = await bearer(t, 'kh1');
    const results = await Promise.all(['A1', 'B2'].map((n) => t.http().patch('/api/v1/me').set('Authorization', auth).set('If-Match', '"v1"').send({ fullName: `Tên ${n}` })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 412]);
  });

  it('email hoặc điện thoại trùng thì 409; nội bộ không tự sửa email, điện thoại', async () => {
    const dup = await t.http().patch('/api/v1/me').set('Authorization', await bearer(t, 'kh1')).set('If-Match', '"v1"').send({ email: 'kh2@vehicleops.local' });
    expect(dup.status).toBe(409);
    const internal = await t.http().patch('/api/v1/me').set('Authorization', await bearer(t, 'nvvh-q1')).set('If-Match', '"v1"').send({ email: 'x@y.vn' });
    expect(internal.status).toBe(400);
    expect(internal.body.errors).toEqual([{ field: 'email', code: 'NOT_EDITABLE' }]);
  });

  it('T-17: gửi lại cùng Idempotency-Key sau khi mất phản hồi trả kết quả cũ, không 412, ghi một lần', async () => {
    const auth = await bearer(t, 'kh1');
    const send = () => t.http().patch('/api/v1/me').set('Authorization', auth).set('If-Match', '"v1"').set('Idempotency-Key', 'khoa-1').send({ fullName: 'Lê Thảo Mới' });
    const first = await send();
    const replay = await send();
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    expect(replay.headers.etag).toBe(first.headers.etag);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    const [row] = await ownerQuery<{ version: number }>(`SELECT version FROM account WHERE email = 'kh1@vehicleops.local'`);
    expect(row!.version).toBe(2);
  });

  it('T-03: cùng khóa, thân khác thì 422 IDEMPOTENCY_KEY_REUSED', async () => {
    const auth = await bearer(t, 'kh1');
    const patch = (name: string) => t.http().patch('/api/v1/me').set('Authorization', auth).set('If-Match', '"v1"').set('Idempotency-Key', 'khoa-2').send({ fullName: name });
    expect((await patch('Tên một')).status).toBe(200);
    const res = await patch('Tên hai');
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('cùng khóa đã dùng ở đường dẫn khác thì 422', async () => {
    const auth = await bearer(t, 'kh1');
    const patch = () => t.http().patch('/api/v1/me').set('Authorization', auth).set('If-Match', '"v1"').set('Idempotency-Key', 'khoa-5').send({ fullName: 'Tên' });
    expect((await patch()).status).toBe(200);
    await ownerQuery(`UPDATE idempotency_record SET route = 'POST /rental-orders' WHERE key = 'khoa-5'`);
    expect((await patch()).body.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('ba yêu cầu song song cùng khóa chỉ ghi một lần', async () => {
    const auth = await bearer(t, 'kh1');
    const send = () => t.http().patch('/api/v1/me').set('Authorization', auth).set('If-Match', '"v1"').set('Idempotency-Key', 'khoa-3').send({ fullName: 'Song song' });
    const results = await Promise.all([send(), send(), send()]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(results.filter((r) => r.headers['idempotent-replayed'] === 'true')).toHaveLength(2);
    const [row] = await ownerQuery<{ version: number }>(`SELECT version FROM account WHERE email = 'kh1@vehicleops.local'`);
    expect(row!.version).toBe(2);
  });

  it('lệnh lỗi không để lại khóa: thử lại cùng khóa được thực thi', async () => {
    const auth = await bearer(t, 'kh1');
    const send = (ifMatch: string) => t.http().patch('/api/v1/me').set('Authorization', auth).set('If-Match', ifMatch).set('Idempotency-Key', 'khoa-4').send({ fullName: 'Tên' });
    expect((await send('"v9"')).status).toBe(412);
    expect((await send('"v1"')).status).toBe(200);
  });
});

describe('POST /me/password', () => {
  it('đổi mật khẩu: giữ phiên hiện tại, thu hồi phiên khác, ghi lưu vết kèm request_id', async () => {
    const a = await login(t, 'kh1', 'customer');
    const b = await login(t, 'kh1', 'customer');
    const res = await t.http().post('/api/v1/me/password').set('Authorization', `Bearer ${a.body.accessToken as string}`).send({ currentPassword: PASSWORD, newPassword: 'mat-khau-moi-123' });
    expect(res.status).toBe(204);
    expect((await t.http().get('/api/v1/me').set('Authorization', `Bearer ${a.body.accessToken as string}`)).status).toBe(200);
    expect((await t.http().get('/api/v1/me').set('Authorization', `Bearer ${b.body.accessToken as string}`)).status).toBe(401);
    expect((await t.http().post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshCookieOf(b)))).status).toBe(401);
    expect((await login(t, 'kh1', undefined, 'mat-khau-moi-123')).status).toBe(200);
    const audit = await ownerQuery<{ request_id: string | null }>(`SELECT request_id FROM audit_event WHERE action = 'PASSWORD_CHANGE'`);
    expect(audit).toHaveLength(1);
    expect(audit[0]!.request_id).toBeTruthy();
  });

  it('mật khẩu hiện tại sai thì 422; mật khẩu nội bộ phải từ 15 ký tự', async () => {
    const wrong = await t.http().post('/api/v1/me/password').set('Authorization', await bearer(t, 'kh1')).send({ currentPassword: 'khong-dung-1', newPassword: 'mat-khau-moi-123' });
    expect(wrong.status).toBe(422);
    expect(wrong.body.errors).toEqual([{ code: 'CURRENT_PASSWORD_INCORRECT', target: 'currentPassword' }]);
    const short = await t.http().post('/api/v1/me/password').set('Authorization', await bearer(t, 'nvvh-q1')).send({ currentPassword: PASSWORD, newPassword: 'muoi-bon-ky-tu' });
    expect(short.status).toBe(400);
    expect(short.body.errors[0].code).toBe('TOO_SHORT');
    const ok = await t.http().post('/api/v1/me/password').set('Authorization', await bearer(t, 'nvvh-q1')).send({ currentPassword: PASSWORD, newPassword: 'mười-lăm-ký-tự-abc' });
    expect(ok.status).toBe(204);
  });
});

describe('D-25: giới hạn sai mật khẩu hiện tại', () => {
  const change = (auth: string, currentPassword: string) =>
    t.http().post('/api/v1/me/password').set('Authorization', auth).send({ currentPassword, newPassword: 'mat-khau-moi-123' });
  const wrongTimes = async (auth: string, n: number) => {
    for (let i = 0; i < n; i++) {
      const r = await change(auth, 'khong-dung-1');
      expect(r.status).toBe(422);
      expect(r.body.errors).toEqual([{ code: 'CURRENT_PASSWORD_INCORRECT', target: 'currentPassword' }]);
    }
  };

  it('sai 4 lần vẫn 422 và phiên còn dùng được', async () => {
    const auth = await bearer(t, 'kh1');
    await wrongTimes(auth, 4);
    expect((await t.http().get('/api/v1/me').set('Authorization', auth)).status).toBe(200);
  });

  it('sai lần 5: 401, thu hồi họ phiên, có lưu vết, tài khoản không bị khóa', async () => {
    const res = await login(t, 'kh1', 'customer');
    const auth = `Bearer ${res.body.accessToken as string}`;
    await wrongTimes(auth, 4);
    expect((await change(auth, 'khong-dung-1')).status).toBe(401);
    expect((await t.http().get('/api/v1/me').set('Authorization', auth)).status).toBe(401);
    expect((await t.http().post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshCookieOf(res)))).status).toBe(401);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE action = 'PASSWORD_CHANGE_LOCKOUT'`)).toHaveLength(1);
    expect((await login(t, 'kh1')).status).toBe(200);
  });

  it('bộ đếm đi theo họ phiên qua lần xoay vòng refresh', async () => {
    const res = await login(t, 'kh1', 'customer');
    await wrongTimes(`Bearer ${res.body.accessToken as string}`, 3);
    const refreshed = await t.http().post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshCookieOf(res)));
    const auth = `Bearer ${refreshed.body.accessToken as string}`;
    await wrongTimes(auth, 1);
    expect((await change(auth, 'khong-dung-1')).status).toBe(401);
    expect((await t.http().get('/api/v1/me').set('Authorization', auth)).status).toBe(401);
  });

  it('nhập đúng sau 3 lần sai thì đổi được và bộ đếm về 0', async () => {
    const res = await login(t, 'kh1', 'customer');
    const auth = `Bearer ${res.body.accessToken as string}`;
    await wrongTimes(auth, 3);
    expect((await change(auth, PASSWORD)).status).toBe(204);
    const [row] = await ownerQuery<{ n: number }>(`SELECT max(password_check_failures)::int AS n FROM refresh_session WHERE revoked_at IS NULL AND replaced_by IS NULL`);
    expect(row!.n).toBe(0);
    await wrongTimes(auth, 4);
    expect((await t.http().get('/api/v1/me').set('Authorization', auth)).status).toBe(200);
  });

  it('hai phiên của cùng tài khoản đếm độc lập', async () => {
    const a = `Bearer ${(await login(t, 'kh1', 'customer')).body.accessToken as string}`;
    const b = `Bearer ${(await login(t, 'kh1', 'customer')).body.accessToken as string}`;
    await wrongTimes(a, 4);
    await wrongTimes(b, 4);
    expect((await t.http().get('/api/v1/me').set('Authorization', a)).status).toBe(200);
    expect((await t.http().get('/api/v1/me').set('Authorization', b)).status).toBe(200);
  });

  it('các lần sai song song vẫn bị đếm đủ: tối đa 5 lần được xét', async () => {
    const auth = await bearer(t, 'kh1');
    const results = await Promise.all(Array.from({ length: 8 }, () => change(auth, 'khong-dung-1')));
    expect(results.filter((r) => r.status === 422)).toHaveLength(4);
    expect(results.filter((r) => r.status === 401).length).toBeGreaterThanOrEqual(1);
  });
});

describe('T-26: lưu vết không sửa được', () => {
  it('UPDATE, DELETE trên audit_event bị từ chối ở cả quyền CSDL và trigger', async () => {
    const consents = [{ purpose: 'SERVICE_PROCESSING', versionNo: 1 }, { purpose: 'IDENTITY_DOCUMENTS', versionNo: 1 }];
    const reg = await t.http().post('/api/v1/auth/register').send({ fullName: 'Vũ Hà', phone: '0912345678', email: 'vh@example.com', password: 'mat-khau-dai-du', consents });
    expect(reg.status).toBe(201);
    await expect(appQuery(`UPDATE audit_event SET action = 'X'`)).rejects.toThrow(/permission denied/);
    await expect(appQuery(`DELETE FROM audit_event`)).rejects.toThrow(/permission denied/);
    await expect(ownerQuery(`UPDATE audit_event SET action = 'X'`)).rejects.toThrow(/chỉ cho phép thêm mới/);
    await expect(ownerQuery(`DELETE FROM audit_event`)).rejects.toThrow(/chỉ cho phép thêm mới/);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE action = 'REGISTER'`)).toHaveLength(1);
  });
});
