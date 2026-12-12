import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, login, ownerQuery, resetData, startApp, type Started } from './helpers';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { await resetData(t); });

const branchId = async (name: string) => (await ownerQuery<{ id: string }>(`SELECT id FROM branch WHERE name = $1`, [name]))[0]!.id;
const accountId = async (token: string) => (await ownerQuery<{ id: string }>(`SELECT id FROM account WHERE email = $1`, [`${token}@vehicleops.local`]))[0]!.id;
const asIt = () => bearer(t, 'it1');

async function etagOfAccount(auth: string, id: string): Promise<string> {
  return (await t.http().get(`/api/v1/accounts/${id}`).set('Authorization', auth)).headers.etag as string;
}

describe('chi nhánh (WI-10)', () => {
  it('công khai chỉ thấy chi nhánh hoạt động, không có người phụ trách và số xe', async () => {
    const res = await t.http().get('/api/v1/branches');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(4);
    expect(res.body.items[0]).not.toHaveProperty('manager');
    expect(res.body.items[0]).not.toHaveProperty('vehicleCount');
  });

  it('nhân viên thấy người phụ trách (C-75) và số xe; chi nhánh ngưng chỉ nhân viên thấy', async () => {
    const auth = await asIt();
    const created = await t.http().post('/api/v1/branches').set('Authorization', auth).send({ name: 'Chi nhánh Gò Vấp', address: 'Gò Vấp, TP. Hồ Chí Minh', phone: '0281000010' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: 'INACTIVE', manager: null, vehicleCount: 0, version: 1 });
    expect(created.headers.etag).toBe('"v1"');

    expect((await t.http().get('/api/v1/branches').set('Authorization', auth)).body.items).toHaveLength(5);
    expect((await t.http().get('/api/v1/branches')).body.items).toHaveLength(4);
    expect((await t.http().get(`/api/v1/branches/${created.body.id as string}`)).status).toBe(404);
    const q1 = (await t.http().get(`/api/v1/branches/${await branchId('Chi nhánh Quận 1')}`).set('Authorization', await bearer(t, 'nvvh-q1'))).body;
    expect(q1.manager).toMatchObject({ staffCode: 'NV-0001', fullName: 'Phạm Long' });
  });

  it('chỉ IT Admin ghi; thiếu If-Match 428; bật hoạt động khi chưa có ROM thì 422 BRANCH_WITHOUT_MANAGER', async () => {
    const auth = await asIt();
    const created = await t.http().post('/api/v1/branches').set('Authorization', auth).send({ name: 'Chi nhánh Gò Vấp', address: 'Gò Vấp', phone: '0281000010' });
    const id = created.body.id as string;
    expect((await t.http().post('/api/v1/branches').set('Authorization', await bearer(t, 'rom1')).send({ name: 'X chi nhánh', address: 'Địa chỉ', phone: '0281000011' })).status).toBe(403);
    expect((await t.http().patch(`/api/v1/branches/${id}`).set('Authorization', auth).send({ status: 'ACTIVE' })).status).toBe(428);
    const res = await t.http().patch(`/api/v1/branches/${id}`).set('Authorization', auth).set('If-Match', '"v1"').send({ status: 'ACTIVE' });
    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual([{ code: 'BRANCH_WITHOUT_MANAGER', target: 'manager' }]);
    expect((await t.http().patch(`/api/v1/branches/${id}`).set('Authorization', auth).set('If-Match', '"v5"').send({ name: 'Tên mới' })).status).toBe(412);
  });

  it('PUT manager thay ROM trong một giao dịch rồi mới bật hoạt động; thu hồi phiên của hai ROM', async () => {
    const auth = await asIt();
    const created = await t.http().post('/api/v1/branches').set('Authorization', auth).send({ name: 'Chi nhánh Gò Vấp', address: 'Gò Vấp', phone: '0281000010' });
    const id = created.body.id as string;
    const nvvh = await accountId('nvvh-q1');
    const set = await t.http().put(`/api/v1/branches/${id}/manager`).set('Authorization', auth).set('If-Match', '"v1"').send({ staffId: nvvh });
    expect(set.status).toBe(200);
    expect(set.body.manager).toMatchObject({ fullName: 'Nguyễn Văn' });
    const on = await t.http().patch(`/api/v1/branches/${id}`).set('Authorization', auth).set('If-Match', set.headers.etag as string).send({ status: 'ACTIVE' });
    expect(on.status).toBe(200);
    expect(on.body.status).toBe('ACTIVE');

    // đổi sang ROM khác: ROM cũ mất vai trò ở chi nhánh này và chi nhánh luôn có đúng một ROM
    const other = await accountId('rom-nvvh');
    const swapped = await t.http().put(`/api/v1/branches/${id}/manager`).set('Authorization', auth).set('If-Match', on.headers.etag as string).send({ staffId: other });
    expect(swapped.body.manager.fullName).toBe('Hồ Nam');
    const [count] = await ownerQuery<{ n: number }>(`SELECT count(*)::int AS n FROM role_assignment ra JOIN role r ON r.id = ra.role_id WHERE ra.branch_id = $1 AND r.name = 'BRANCH_MANAGER' AND ra.revoked_at IS NULL`, [id]);
    expect(count!.n).toBe(1);
    const lost = (await login(t, 'nvvh-q1', 'internal')).body.user.roles as string[];
    expect(lost).toEqual(['NVVH']);
  });

  it('IT Admin không thể được gán làm ROM', async () => {
    const auth = await asIt();
    const id = await branchId('Chi nhánh Quận 3');
    const res = await t.http().put(`/api/v1/branches/${id}/manager`).set('Authorization', auth).set('If-Match', '"v1"').send({ staffId: await accountId('it1') });
    expect(res.status).toBe(422);
    expect(res.body.errors[0].code).toBe('IT_ADMIN_CANNOT_COMBINE');
  });
});

describe('tài khoản nội bộ (WI-09)', () => {
  it('chỉ IT Admin truy cập', async () => {
    expect((await t.http().get('/api/v1/accounts').set('Authorization', await bearer(t, 'rom1'))).status).toBe(403);
    expect((await t.http().get('/api/v1/accounts')).status).toBe(401);
  });

  it('danh sách có mã nhân viên, phân trang, tìm theo tên và lọc vai trò', async () => {
    const auth = await asIt();
    const all = await t.http().get('/api/v1/accounts').set('Authorization', auth);
    expect(all.body.meta).toEqual({ total: 8, page: 1, pageSize: 20 });
    expect(all.body.items[0]).toMatchObject({ staffCode: 'NV-0001', fullName: 'Phạm Long', roles: ['ROM'], status: 'ACTIVE', etag: '"v1"' });
    expect((await t.http().get('/api/v1/accounts').query({ q: 'hồ nam' }).set('Authorization', auth)).body.meta.total).toBe(1);
    expect((await t.http().get('/api/v1/accounts').query({ role: 'GIAM_DOC' }).set('Authorization', auth)).body.meta.total).toBe(2);
    expect((await t.http().get('/api/v1/accounts').query({ pageSize: 101 }).set('Authorization', auth)).status).toBe(400);
    const kiemNhiem = all.body.items.find((a: { staffCode: string }) => a.staffCode === 'NV-0008');
    expect(kiemNhiem.roles).toEqual(['GIAM_DOC', 'ROM']);
  });

  it('tạo tài khoản: máy chủ cấp mã NV- kế tiếp, chưa đăng nhập được cho tới khi đặt mật khẩu', async () => {
    const auth = await asIt();
    const q3 = await branchId('Chi nhánh Quận 3');
    const body = { fullName: 'Vũ Hà Nhân', email: 'Nhan@Example.com', phone: '0911111111', roles: ['NVVH'], branchIds: [q3] };
    const res = await t.http().post('/api/v1/accounts').set('Authorization', auth).send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ staffCode: 'NV-0009', email: 'nhan@example.com', roles: ['NVVH'], branchIds: [q3], status: 'ACTIVE' });
    expect(res.headers.location).toBe(`/api/v1/accounts/${res.body.id as string}`);
    expect((await t.http().post('/api/v1/auth/login').send({ identifier: 'nhan@example.com', password: 'Demo@12345' })).status).toBe(401);

    expect((await t.http().post('/api/v1/accounts').set('Authorization', auth).send({ ...body, phone: '0922222222' })).status).toBe(409);
    const sent = await t.http().post(`/api/v1/accounts/${res.body.id as string}/password-reset`).set('Authorization', auth);
    expect(sent.status).toBe(202);
    expect(sent.body).toEqual({ sentTo: 'nh***@example.com', expiresInMinutes: 30 });
    await expect.poll(() => t.mailer.sent.find((m) => m.to === 'nhan@example.com')?.text, { timeout: 30_000 }).toContain('http://localhost:5172/dat-lai-mat-khau/');
  });

  it('BR-S38 và quy tắc chi nhánh: 422 cho tổ hợp sai, 400 cho dữ liệu sai, ROM thứ hai của một chi nhánh bị từ chối', async () => {
    const auth = await asIt();
    const q1 = await branchId('Chi nhánh Quận 1');
    const base = { fullName: 'Người Mới', email: 'moi@example.com', phone: '0933333333' };
    const post = (b: object) => t.http().post('/api/v1/accounts').set('Authorization', auth).send({ ...base, ...b });

    const itPlus = await post({ roles: ['IT_ADMIN', 'NVVH'], branchIds: [q1] });
    expect(itPlus.status).toBe(422);
    expect(itPlus.body.errors).toEqual([{ code: 'IT_ADMIN_CANNOT_COMBINE', target: 'roles' }]);
    expect((await post({ roles: ['GIAM_DOC', 'NVVH'], branchIds: [q1] })).body.errors[0].code).toBe('ROLE_COMBINATION_NOT_ALLOWED');
    expect((await post({ roles: ['NVVH'] })).body.errors).toEqual([{ field: 'branchIds', code: 'REQUIRED' }]);
    expect((await post({ roles: ['IT_ADMIN'], branchIds: [q1] })).body.errors).toEqual([{ field: 'branchIds', code: 'NOT_ALLOWED_FOR_ROLE' }]);
    expect((await post({ roles: ['KHAC'], branchIds: [] })).status).toBe(400);
    const second = await post({ roles: ['ROM'], branchIds: [q1] });
    expect(second.status).toBe(422);
    expect(second.body.errors).toEqual([{ code: 'BRANCH_MANAGER_EXISTS', target: 'branchIds' }]);
    expect(await ownerQuery(`SELECT 1 FROM account WHERE email = 'moi@example.com'`)).toHaveLength(0);
  });

  it('khóa: cần lý do và If-Match, không tự khóa, thu hồi phiên ngay, mở khóa được', async () => {
    const auth = await asIt();
    const target = await accountId('nvvh-q1');
    const targetAuth = await bearer(t, 'nvvh-q1');
    const etag = await etagOfAccount(auth, target);
    const lock = (body: object, ifMatch = etag) => t.http().post(`/api/v1/accounts/${target}/lock`).set('Authorization', auth).set('If-Match', ifMatch).send(body);

    expect((await lock({})).body.errors).toEqual([{ field: 'reason', code: 'REQUIRED' }]);
    expect((await t.http().post(`/api/v1/accounts/${target}/lock`).set('Authorization', auth).send({ reason: 'Nghỉ việc' })).status).toBe(428);
    const self = await t.http().post(`/api/v1/accounts/${await accountId('it1')}/lock`).set('Authorization', auth).set('If-Match', await etagOfAccount(auth, await accountId('it1'))).send({ reason: 'Tự khóa' });
    expect(self.body.errors).toEqual([{ code: 'CANNOT_LOCK_SELF', target: 'account' }]);

    const locked = await lock({ reason: 'Nghỉ việc' });
    expect(locked.status).toBe(200);
    expect(locked.body).toMatchObject({ status: 'LOCKED', sessionsRevoked: 1, version: 2 });
    expect((await t.http().get('/api/v1/me').set('Authorization', targetAuth)).status).toBe(401);
    expect((await login(t, 'nvvh-q1')).status).toBe(403);
    expect((await lock({ reason: 'Lần hai' }, locked.headers.etag as string)).status).toBe(409);

    const unlocked = await t.http().post(`/api/v1/accounts/${target}/unlock`).set('Authorization', auth).set('If-Match', locked.headers.etag as string);
    expect(unlocked.body.status).toBe('ACTIVE');
    expect((await login(t, 'nvvh-q1')).status).toBe(200);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE action IN ('LOCK','UNLOCK') AND entity_id = $1`, [target])).toHaveLength(2);
  });

  it('gán vai trò: thu hồi phiên, giữ vai trò cũ khi bị từ chối, không tự bỏ vai trò quản trị', async () => {
    const auth = await asIt();
    const target = await accountId('nvvh-q1b');
    const q1 = await branchId('Chi nhánh Quận 1');
    const q3 = await branchId('Chi nhánh Quận 3');
    const etag = await etagOfAccount(auth, target);
    const assign = (id: string, body: object, ifMatch: string) => t.http().post(`/api/v1/accounts/${id}/role-assignments`).set('Authorization', auth).set('If-Match', ifMatch).send(body);

    const bad = await assign(target, { roles: ['NVVH', 'IT_ADMIN'], branchIds: [q1] }, etag);
    expect(bad.status).toBe(422);
    const ok = await assign(target, { roles: ['NVVH'], branchIds: [q1, q3] }, etag);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ roles: ['NVVH'], sessionsRevoked: 0, version: 2 });
    expect(ok.body.branchIds.sort()).toEqual([q1, q3].sort());
    const self = await accountId('it1');
    expect((await assign(self, { roles: ['NVVH'], branchIds: [q1] }, await etagOfAccount(auth, self))).body.errors).toEqual([{ code: 'CANNOT_CHANGE_SELF', target: 'roles' }]);
  });

  it('bỏ ROM của chi nhánh đang hoạt động thì 422 BRANCH_WITHOUT_MANAGER và vai trò cũ giữ nguyên', async () => {
    const auth = await asIt();
    const rom = await accountId('rom-nvvh');
    const res = await t.http().post(`/api/v1/accounts/${rom}/role-assignments`).set('Authorization', auth).set('If-Match', await etagOfAccount(auth, rom)).send({ roles: ['NVVH'], branchIds: [await branchId('Chi nhánh Thủ Đức')] });
    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual([{ code: 'BRANCH_WITHOUT_MANAGER', target: 'branchIds' }]);
    expect((await t.http().get(`/api/v1/accounts/${rom}`).set('Authorization', auth)).body.roles).toEqual(['ROM', 'NVVH']);
  });

  it('PATCH cần If-Match, trùng email thì 409', async () => {
    const auth = await asIt();
    const id = await accountId('nvvh-q3');
    const etag = await etagOfAccount(auth, id);
    expect((await t.http().patch(`/api/v1/accounts/${id}`).set('Authorization', auth).set('If-Match', etag).send({ email: 'rom1@vehicleops.local' })).status).toBe(409);
    const ok = await t.http().patch(`/api/v1/accounts/${id}`).set('Authorization', auth).set('If-Match', etag).send({ fullName: 'Mai Anh B' });
    expect(ok.body).toMatchObject({ fullName: 'Mai Anh B', version: 2 });
  });
});
