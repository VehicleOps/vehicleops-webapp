import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, cookieHeader, login, ownerQuery, refreshCookieOf, resetData, startApp, type Started } from './helpers';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { await resetData(t); });

const idOf = async (token: string) => (await ownerQuery<{ id: string }>(`SELECT id FROM account WHERE email = $1`, [`${token}@vehicleops.local`]))[0]!.id;
const etagOf = async (auth: string, id: string) => (await t.http().get(`/api/v1/accounts/${id}`).set('Authorization', auth)).headers.etag as string;
const mailTo = (to: string) => t.mailer.sent.filter((m) => m.to === to);

describe('chống chiếm tài khoản qua đổi liên hệ (BR-P10)', () => {
  it('IT Admin đổi email của Giám đốc: liên kết đặt lại đang chờ vô hiệu, phiên bị thu hồi, thư báo về email cũ, nhật ký che bớt', async () => {
    const it = await bearer(t, 'it1');
    const gd = await idOf('gd1');
    const gdSession = await login(t, 'gd1', 'internal');
    await t.http().post(`/api/v1/accounts/${gd}/password-reset`).set('Authorization', it);
    await expect.poll(() => mailTo('gd1@vehicleops.local').length, { timeout: 30_000 }).toBe(1);
    const token = /dat-lai-mat-khau\/([\w-]+)/.exec(mailTo('gd1@vehicleops.local')[0]!.text)![1]!;

    const patch = await t.http().patch(`/api/v1/accounts/${gd}`).set('Authorization', it).set('If-Match', await etagOf(it, gd)).send({ email: 'attacker@example.com' });
    expect(patch.status).toBe(200);
    // liên kết cũ không còn dùng được, kể cả với mật khẩu hợp lệ
    const reuse = await t.http().post('/api/v1/auth/password-reset/confirm').send({ token, newPassword: 'mat-khau-moi-rat-dai-123' });
    expect(reuse.status).toBe(400);
    expect(reuse.body.errors).toEqual([{ field: 'token', code: 'INVALID_OR_EXPIRED' }]);
    expect((await t.http().get('/api/v1/me').set('Authorization', `Bearer ${gdSession.body.accessToken as string}`)).status).toBe(401);
    await expect.poll(() => mailTo('gd1@vehicleops.local').length, { timeout: 30_000 }).toBe(2);
    expect(mailTo('gd1@vehicleops.local')[1]!.subject).toContain('thay đổi');
    expect(mailTo('gd1@vehicleops.local')[1]!.text).not.toContain('attacker@example.com');

    const [audit] = await ownerQuery<{ payload: { email: { from: string; to: string } } }>(`SELECT payload FROM audit_event WHERE action = 'CONTACT_CHANGE'`);
    expect(audit!.payload.email).toEqual({ from: 'gd***@vehicleops.local', to: 'at***@example.com' });
    expect(JSON.stringify(audit)).not.toContain('attacker@example.com');
  });

  it('đổi số điện thoại cũng hủy liên kết và thu hồi phiên', async () => {
    const it = await bearer(t, 'it1');
    const target = await idOf('nvvh-q1');
    const session = await login(t, 'nvvh-q1', 'internal');
    const patch = await t.http().patch(`/api/v1/accounts/${target}`).set('Authorization', it).set('If-Match', await etagOf(it, target)).send({ phone: '0988888888' });
    expect(patch.status).toBe(200);
    expect((await t.http().get('/api/v1/me').set('Authorization', `Bearer ${session.body.accessToken as string}`)).status).toBe(401);
    const [audit] = await ownerQuery<{ payload: { phone: { to: string } } }>(`SELECT payload FROM audit_event WHERE action = 'CONTACT_CHANGE'`);
    expect(audit!.payload.phone.to).toBe('098***88');
  });

  it('chỉ sửa họ tên thì không đụng tới phiên', async () => {
    const it = await bearer(t, 'it1');
    const target = await idOf('nvvh-q1');
    const session = await login(t, 'nvvh-q1', 'internal');
    await t.http().patch(`/api/v1/accounts/${target}`).set('Authorization', it).set('If-Match', await etagOf(it, target)).send({ fullName: 'Nguyễn Văn B' });
    expect((await t.http().get('/api/v1/me').set('Authorization', `Bearer ${session.body.accessToken as string}`)).status).toBe(200);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE action = 'CONTACT_CHANGE'`)).toHaveLength(0);
  });

  it('khách tự đổi email: giữ phiên hiện tại, thu hồi phiên khác, báo về email cũ', async () => {
    const a = await login(t, 'kh1', 'customer');
    const b = await login(t, 'kh1', 'customer');
    const authA = `Bearer ${a.body.accessToken as string}`;
    const patch = await t.http().patch('/api/v1/me').set('Authorization', authA).set('If-Match', '"v1"').send({ email: 'moi@example.com' });
    expect(patch.status).toBe(200);
    expect((await t.http().get('/api/v1/me').set('Authorization', authA)).status).toBe(200);
    expect((await t.http().get('/api/v1/me').set('Authorization', `Bearer ${b.body.accessToken as string}`)).status).toBe(401);
    expect((await t.http().post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshCookieOf(b)))).status).toBe(401);
    await expect.poll(() => mailTo('kh1@vehicleops.local').length, { timeout: 30_000 }).toBe(1);
  });
});

describe('thông báo khi gán vai trò Giám đốc', () => {
  it('tạo tài khoản Giám đốc: mọi Giám đốc đang hoạt động nhận thông báo và thư', async () => {
    const it = await bearer(t, 'it1');
    const res = await t.http().post('/api/v1/accounts').set('Authorization', it).send({ fullName: 'Người Mới', email: 'giamdoc.moi@example.com', phone: '0944444444', roles: ['GIAM_DOC'] });
    expect(res.status).toBe(201);
    const rows = await ownerQuery<{ email: string; ref_id: string }>(`SELECT a.email, n.ref_id FROM notification n JOIN account a ON a.id = n.recipient_account_id WHERE n.notif_type = 'DIRECTOR_GRANTED'`);
    expect(rows.map((r) => r.email).sort()).toEqual(['gd-rom@vehicleops.local', 'gd1@vehicleops.local']);
    expect(rows.every((r) => r.ref_id === res.body.id)).toBe(true);
    await expect.poll(() => t.mailer.sent.filter((m) => m.subject.includes('Giám đốc')).length, { timeout: 30_000 }).toBe(2);
  });

  it('gán thêm vai trò Giám đốc cho tài khoản đang có: thông báo; gán lại khi đã có thì không thông báo lại', async () => {
    const it = await bearer(t, 'it1');
    const rom = await idOf('rom1');
    const q1 = (await ownerQuery<{ id: string }>(`SELECT id FROM branch WHERE name = 'Chi nhánh Quận 1'`))[0]!.id;
    const q3 = (await ownerQuery<{ id: string }>(`SELECT id FROM branch WHERE name = 'Chi nhánh Quận 3'`))[0]!.id;
    const assign = async () => t.http().post(`/api/v1/accounts/${rom}/role-assignments`).set('Authorization', it).set('If-Match', await etagOf(it, rom)).send({ roles: ['GIAM_DOC', 'ROM'], branchIds: [q1, q3] });
    expect((await assign()).status).toBe(200);
    expect(await ownerQuery(`SELECT 1 FROM notification WHERE notif_type = 'DIRECTOR_GRANTED'`)).toHaveLength(2);
    expect((await assign()).status).toBe(200);
    expect(await ownerQuery(`SELECT 1 FROM notification WHERE notif_type = 'DIRECTOR_GRANTED'`)).toHaveLength(2);
  });
});

describe('khách tạo tại quầy không có email, mật khẩu', () => {
  it('đăng nhập như sai mật khẩu; không gửi thư đặt lại; IT Admin nhận NO_EMAIL', async () => {
    const [row] = await ownerQuery<{ id: string }>(`
      WITH a AS (INSERT INTO account (phone, full_name, status) VALUES ('0988777666', 'Khách tại quầy', 'ACTIVE') RETURNING id)
      INSERT INTO customer_account (account_id) SELECT id FROM a RETURNING account_id AS id`);
    const login = await t.http().post('/api/v1/auth/login').send({ identifier: '0988777666', password: 'Demo@12345' });
    expect(login.status).toBe(401);
    expect(login.body.code).toBe('UNAUTHENTICATED');
    expect((await t.http().post('/api/v1/auth/password-reset').send({ identifier: '0988777666' })).status).toBe(202);
    expect(await ownerQuery(`SELECT 1 FROM password_reset_token WHERE account_id = $1`, [row!.id])).toHaveLength(0);
    const res = await t.http().post(`/api/v1/accounts/${row!.id}/password-reset`).set('Authorization', await bearer(t, 'it1'));
    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual([{ code: 'NO_EMAIL', target: 'account' }]);
  });
});

describe('giới hạn gửi liên kết đặt lại', () => {
  it('tối đa 3 lần mỗi giờ cho mỗi tài khoản, quá thì 429 kèm Retry-After; hết giờ gửi lại được', async () => {
    const it = await bearer(t, 'it1');
    const target = await idOf('nvvh-q1');
    const send = () => t.http().post(`/api/v1/accounts/${target}/password-reset`).set('Authorization', it);
    for (let i = 0; i < 3; i++) expect((await send()).status).toBe(202);
    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(3000);
    t.clock.advance(61);
    const again = await bearer(t, 'it1');
    expect((await t.http().post(`/api/v1/accounts/${target}/password-reset`).set('Authorization', again)).status).toBe(202);
  });
});

describe('hàng đợi thư và dãy mã nhân viên', () => {
  it('tác vụ thư giữ tối đa 30 phút (token đặt lại nằm trong nội dung tác vụ)', async () => {
    await t.http().post('/api/v1/auth/password-reset').send({ identifier: 'kh1@vehicleops.local' });
    await expect.poll(() => t.mailer.sent.length, { timeout: 30_000 }).toBe(1);
    const queues = await ownerQuery<{ name: string; retention_seconds: number; deletion_seconds: number }>(
      `SELECT name, retention_seconds, deletion_seconds FROM pgboss.queue WHERE name IN ('email.send', 'identity.password-reset')`,
    );
    expect(queues).toHaveLength(2);
    for (const q of queues) expect([q.retention_seconds, q.deletion_seconds]).toEqual([1800, 1800]);
    const jobs = await ownerQuery<{ retention: number }>(`SELECT extract(epoch FROM (keep_until - created_on))::int AS retention FROM pgboss.job WHERE name IN ('email.send', 'identity.password-reset')`);
    expect(jobs.length).toBeGreaterThan(0);
    for (const j of jobs) expect(j.retention).toBeLessThanOrEqual(1800);
  });

  it('sau khi chạy dữ liệu mẫu, tài khoản đầu tiên IT Admin tạo nhận mã kế tiếp, không trùng', async () => {
    const it = await bearer(t, 'it1');
    const q1 = (await ownerQuery<{ id: string }>(`SELECT id FROM branch WHERE name = 'Chi nhánh Quận 1'`))[0]!.id;
    const body = (n: number) => ({ fullName: `Người ${n} Mới`, email: `moi${n}@example.com`, phone: `0977000${n}00`, roles: ['NVVH'], branchIds: [q1] });
    const first = await t.http().post('/api/v1/accounts').set('Authorization', it).send(body(1));
    const second = await t.http().post('/api/v1/accounts').set('Authorization', it).send(body(2));
    expect([first.status, second.status]).toEqual([201, 201]);
    expect([first.body.staffCode, second.body.staffCode]).toEqual(['NV-0009', 'NV-0010']);
  });

  // CSDL đòi used_at, expires_at sau created_at: cả ba phải lấy cùng đồng hồ ứng dụng.
  it('đồng hồ ứng dụng chậm hơn CSDL vẫn đăng nhập và gửi lại liên kết được', async () => {
    t.clock.advance(-5);
    const it = await bearer(t, 'it1');
    const target = await idOf('nvvh-q3');
    for (let i = 0; i < 2; i++) expect((await t.http().post(`/api/v1/accounts/${target}/password-reset`).set('Authorization', it)).status).toBe(202);
  });
});
