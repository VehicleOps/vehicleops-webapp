import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { appQuery, bearer, login, ownerQuery, resetData, startApp, type Started } from './helpers';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { await resetData(t); });

const put = (auth: string, key: string, body: object, ifMatch: string) =>
  t.http().put(`/api/v1/policy-parameters/${key}`).set('Authorization', auth).set('If-Match', ifMatch).send(body);

describe('tham số chính sách (WI-11)', () => {
  it('khách và công khai chỉ thấy tham số hiển thị cho khách; nhân viên thấy tất cả, lọc theo nhóm', async () => {
    const pub = await t.http().get('/api/v1/policy-parameters');
    expect(pub.status).toBe(200);
    expect(pub.body.map((p: { key: string }) => p.key).sort()).toEqual(['COMPLAINT_WINDOW_DAYS', 'FORFEIT_RATE', 'G', 'H', 'M', 'ONE_WAY_FEE', 'P']);
    expect((await t.http().get('/api/v1/policy-parameters/W')).status).toBe(404);
    const staff = await t.http().get('/api/v1/policy-parameters').set('Authorization', await bearer(t, 'rom1'));
    expect(staff.body.length).toBeGreaterThan(15);
    const ai = await t.http().get('/api/v1/policy-parameters').query({ group: 'AI' }).set('Authorization', await bearer(t, 'gd1'));
    expect(ai.body.map((p: { key: string }) => p.key).sort()).toEqual(['RP01_ENABLED', 'RP01_TIMEOUT', 'RP02_ENABLED', 'RP02_TIMEOUT', 'THETA']);
    expect(staff.body.find((p: { key: string }) => p.key === 'H')).toMatchObject({ value: 24, unit: 'gio', min: 1, max: 72, version: 1, etag: '"v1"', valueType: 'NUMBER' });
  });

  it('BR-P10: chỉ Giám đốc ghi; ROM, IT Admin, khách bị 403; tài khoản kiêm ROM đang dùng vai trò ROM cũng bị 403', async () => {
    for (const who of ['rom1', 'it1', 'nvvh-q1', 'kh1']) expect((await put(await bearer(t, who), 'H', { value: 48 }, '"v1"')).status).toBe(403);
    const res = await login(t, 'gd-rom', 'internal');
    const auth = `Bearer ${res.body.accessToken as string}`;
    expect((await put(auth, 'H', { value: 48 }, '"v1"')).status).toBe(200);
    await t.http().post('/api/v1/auth/switch-role').set('Authorization', auth).send({ role: 'ROM' });
    expect((await put(auth, 'H', { value: 60 }, '"v2"')).status).toBe(403);
  });

  it('TC-GEN-003: miền K 3 đến 14; ngoài miền bị từ chối kèm 400 theo trường', async () => {
    const auth = await bearer(t, 'gd1');
    const etag = async () => (await t.http().get('/api/v1/policy-parameters/COMPLAINT_WINDOW_DAYS').set('Authorization', auth)).headers.etag as string;
    for (const [value, status] of [[2, 400], [3, 200], [14, 200], [15, 400]] as const) {
      const res = await put(auth, 'COMPLAINT_WINDOW_DAYS', { value }, await etag());
      expect(res.status, `K=${value}`).toBe(status);
      if (status === 400) expect(res.body.errors).toEqual([{ field: 'value', code: 'OUT_OF_RANGE' }]);
    }
  });

  it('ghi bản ghi mới (không sửa bản cũ), tăng phiên bản, trigger của nhóm ghi lưu vết một lần', async () => {
    const auth = await bearer(t, 'gd1');
    const res = await put(auth, 'H', { value: 48 }, '"v1"');
    expect(res.body).toMatchObject({ key: 'H', value: 48, version: 2, etag: '"v2"' });
    expect(res.headers.etag).toBe('"v2"');
    expect((await put(auth, 'H', { value: 36 }, '"v1"')).status).toBe(412);
    expect((await t.http().put('/api/v1/policy-parameters/H').set('Authorization', auth).send({ value: 36 })).status).toBe(428);
    expect(await ownerQuery(`SELECT 1 FROM policy_parameter WHERE param_key = 'H'`)).toHaveLength(1);
    const audit = await ownerQuery<{ from_state: string | null; to_state: string }>(`SELECT from_state, to_state FROM audit_event WHERE action = 'POLICY_PARAMETER_CHANGE'`);
    expect(audit).toEqual([{ from_state: null, to_state: '48' }]);
    await expect(appQuery(`UPDATE policy_parameter SET value = '1'`)).rejects.toThrow(/permission denied/);
    // khách đã thấy giá trị mới ở endpoint công khai
    expect((await t.http().get('/api/v1/policy-parameters/H')).body.value).toBe(48);
  });

  it('hai người cùng lưu với cùng ETag: chỉ một bản ghi được thêm', async () => {
    const auth = await bearer(t, 'gd1');
    const results = await Promise.all([put(auth, 'W', { value: 45 }, '"v1"'), put(auth, 'W', { value: 50 }, '"v1"')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 412]);
    expect(await ownerQuery(`SELECT 1 FROM policy_parameter WHERE param_key = 'W'`)).toHaveLength(1);
  });

  it('ngày hiệu lực: tương lai thì giá trị hiện tại chưa đổi; quá khứ hoặc sai định dạng bị từ chối', async () => {
    const auth = await bearer(t, 'gd1');
    const future = new Date(Date.now() + 3 * 86400_000 + 7 * 3600_000).toISOString().slice(0, 10);
    const res = await put(auth, 'H', { value: 12, effectiveFrom: future }, '"v1"');
    expect(res.status).toBe(200);
    expect(res.body.value).toBe(24);
    t.clock.advance(4 * 24 * 60);
    expect((await t.http().get('/api/v1/policy-parameters/H')).body).toMatchObject({ value: 12, effectiveFrom: future });
    const again = await bearer(t, 'gd1');
    expect((await put(again, 'W', { value: 45, effectiveFrom: '2020-01-01' }, '"v1"')).body.errors).toEqual([{ field: 'effectiveFrom', code: 'MUST_NOT_BE_PAST' }]);
    expect((await put(again, 'W', { value: 45, effectiveFrom: '31/12/2030' }, '"v1"')).body.errors).toEqual([{ field: 'effectiveFrom', code: 'INVALID_DATE' }]);
  });

  it('ràng buộc chéo trên bộ giá trị sau khi lưu: M < X, G ≤ khoảng đệm (K ≤ thời gian giữ cọc không vi phạm được vì K tối đa 14 còn thời gian giữ tối thiểu 15)', async () => {
    const auth = await bearer(t, 'gd1');
    const m = await put(auth, 'M', { value: 12 }, '"v1"');
    expect(m.status).toBe(200);
    const x = await put(auth, 'X', { value: 12 }, '"v1"');
    expect(x.status).toBe(422);
    expect(x.body.errors).toEqual([{ code: 'CROSS_CONSTRAINT', target: 'X', rule: 'M < X' }]);
    const g = await put(auth, 'BUFFER_MINUTES', { value: 30 }, '"v1"');
    expect(g.status).toBe(200);
    const g2 = await put(auth, 'G', { value: 45 }, '"v1"');
    expect(g2.status).toBe(422);
    expect(g2.body.errors[0].target).toBe('G');
  });

  it('tham số bật tắt chỉ nhận 0 hoặc 1; không có khóa thì 404', async () => {
    const auth = await bearer(t, 'gd1');
    expect((await put(auth, 'RP01_ENABLED', { value: 2 }, '"v1"')).status).toBe(400);
    expect((await put(auth, 'RP01_ENABLED', { value: 0 }, '"v1"')).status).toBe(200);
    expect((await put(auth, 'KHONG_CO', { value: 1 }, '"v1"')).status).toBe(404);
  });
});

describe('văn bản điều khoản (WI-12)', () => {
  const draft = (auth: string, extra: object = {}) =>
    t.http().post('/api/v1/terms-versions').set('Authorization', auth).send({ kind: 'RENTAL_TERMS', content: 'Nội dung điều khoản phiên bản mới dài hơn hai mươi ký tự.', effectiveFrom: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10), ...extra });

  it('chỉ Giám đốc soạn; bản nháp có ETag, trường kiểm tra theo ngày và độ dài', async () => {
    expect((await draft(await bearer(t, 'rom1'))).status).toBe(403);
    const auth = await bearer(t, 'gd1');
    const res = await draft(auth);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ kind: 'RENTAL_TERMS', version: '2', status: 'DRAFT', etag: '"v1"' });
    expect(res.headers.location).toBe(`/api/v1/terms-versions/${res.body.id as string}`);
    expect((await draft(auth, { content: 'ngắn' })).body.errors).toEqual([{ field: 'content', code: 'TOO_SHORT' }]);
    expect((await draft(auth, { effectiveFrom: '2020-01-01' })).body.errors).toEqual([{ field: 'effectiveFrom', code: 'MUST_NOT_BE_PAST' }]);
    expect((await draft(auth, { kind: 'KHAC' })).status).toBe(400);
  });

  it('khả năng nhìn thấy: công khai chỉ bản hiện hành; quản lý thấy cả nháp; bản khác 404', async () => {
    const auth = await bearer(t, 'gd1');
    const created = await draft(auth);
    const id = created.body.id as string;
    expect((await t.http().get('/api/v1/terms-versions')).body).toHaveLength(5);
    expect((await t.http().get('/api/v1/terms-versions').set('Authorization', await bearer(t, 'kh1'))).body.every((v: { status: string }) => v.status !== 'DRAFT')).toBe(true);
    const mgr = await t.http().get('/api/v1/terms-versions').query({ status: 'DRAFT' }).set('Authorization', await bearer(t, 'it1'));
    expect(mgr.body.map((v: { id: string }) => v.id)).toEqual([id]);
    expect((await t.http().get(`/api/v1/terms-versions/${id}`)).status).toBe(404);
    const detail = await t.http().get(`/api/v1/terms-versions/${id}`).set('Authorization', await bearer(t, 'rom1'));
    expect(detail.body.content).toContain('phiên bản mới');
  });

  it('sửa nháp cần If-Match; công bố làm bản mới thành hiện hành, bản cũ thành đã thay thế, ghi lưu vết một lần', async () => {
    const auth = await bearer(t, 'gd1');
    const created = await draft(auth);
    const id = created.body.id as string;
    expect((await t.http().put(`/api/v1/terms-versions/${id}`).set('Authorization', auth).send({ content: 'Nội dung đã sửa đủ dài hơn hai mươi ký tự.' })).status).toBe(428);
    const edited = await t.http().put(`/api/v1/terms-versions/${id}`).set('Authorization', auth).set('If-Match', '"v1"').send({ content: 'Nội dung đã sửa đủ dài hơn hai mươi ký tự.' });
    expect(edited.status).toBe(200);
    expect(edited.body.etag).toBe('"v2"');
    expect((await t.http().put(`/api/v1/terms-versions/${id}`).set('Authorization', auth).set('If-Match', '"v1"').send({ content: 'Nội dung khác đủ dài hơn hai mươi ký tự.' })).status).toBe(412);

    // khách đã đồng ý bản 1 của điều khoản thuê xe không bị ảnh hưởng; mục đích dữ liệu mới là bản của mục đích đó
    const pub = await t.http().post(`/api/v1/terms-versions/${id}/publish`).set('Authorization', auth).set('If-Match', '"v2"');
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({ status: 'CURRENT', effect: 'IMMEDIATE', customersToReaccept: 0 });
    const current = (await t.http().get('/api/v1/terms-versions/current')).body;
    expect(current).toMatchObject({ version: '2', content: 'Nội dung đã sửa đủ dài hơn hai mươi ký tự.' });
    const list = (await t.http().get('/api/v1/terms-versions').set('Authorization', auth).query({ status: 'SUPERSEDED' })).body;
    expect(list).toHaveLength(1);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE action = 'PUBLISH' AND entity_type = 'PolicyVersion'`)).toHaveLength(6);
    expect((await t.http().put(`/api/v1/terms-versions/${id}`).set('Authorization', auth).set('If-Match', '"v3"').send({ content: 'Sửa bản đã công bố đủ dài hai mươi ký tự.' })).status).toBe(409);
    expect((await t.http().post(`/api/v1/terms-versions/${id}/publish`).set('Authorization', auth).set('If-Match', '"v3"')).status).toBe(409);
  });

  it('AC-22: công bố mục đích dữ liệu làm khách phải đồng ý lại, đếm đúng số khách', async () => {
    const gd = await bearer(t, 'gd1');
    const created = await draft(gd, { kind: 'SERVICE_PROCESSING' });
    const pub = await t.http().post(`/api/v1/terms-versions/${created.body.id as string}/publish`).set('Authorization', gd).set('If-Match', '"v1"');
    expect(pub.body.customersToReaccept).toBe(2);
    const consents = await t.http().get('/api/v1/me/consents').set('Authorization', await bearer(t, 'kh1'));
    const sp = consents.body.items.find((c: { purpose: string }) => c.purpose === 'SERVICE_PROCESSING');
    expect(sp).toMatchObject({ accepted: true, versionNo: 1, currentVersionNo: 2, needsReaccept: true });
    expect(consents.body.meta.requiresAction).toBe(true);
  });

  it('ngày hiệu lực ở tương lai chưa công bố được (chờ ERD-19): 422 NOT_ELIGIBLE, bản nháp giữ nguyên', async () => {
    const auth = await bearer(t, 'gd1');
    const future = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);
    const created = await draft(auth, { effectiveFrom: future });
    const res = await t.http().post(`/api/v1/terms-versions/${created.body.id as string}/publish`).set('Authorization', auth).set('If-Match', '"v1"');
    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual([{ code: 'NOT_ELIGIBLE', target: 'effectiveFrom' }]);
    expect((await t.http().get(`/api/v1/terms-versions/${created.body.id as string}`).set('Authorization', auth)).body.status).toBe('DRAFT');
  });
});

describe('sự đồng ý dữ liệu cá nhân (C-79)', () => {
  it('khách xem bốn mục đích; chưa đồng ý mục tùy chọn; chỉ khách dùng được', async () => {
    const res = await t.http().get('/api/v1/me/consents').set('Authorization', await bearer(t, 'kh1'));
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { purpose: string; accepted: boolean }) => `${i.purpose}:${i.accepted}`)).toEqual([
      'SERVICE_PROCESSING:true', 'IDENTITY_DOCUMENTS:true', 'MARKETING:false', 'AI_PERSONALIZATION:false',
    ]);
    expect(res.body.meta.requiresAction).toBe(false);
    expect((await t.http().get('/api/v1/me/consents').set('Authorization', await bearer(t, 'rom1'))).status).toBe(403);
  });

  it('đồng ý theo {purpose, versionNo}; phiên bản cũ thì 422; gửi lại cùng phiên bản không tạo bản ghi thừa', async () => {
    const auth = await bearer(t, 'kh1');
    const post = (items: object[]) => t.http().post('/api/v1/me/consents').set('Authorization', auth).send({ items });
    const ok = await post([{ purpose: 'MARKETING', versionNo: 1 }]);
    expect(ok.status).toBe(200);
    expect(ok.body.items[0]).toMatchObject({ purpose: 'MARKETING', accepted: true, versionNo: 1, needsReaccept: false });
    await post([{ purpose: 'MARKETING', versionNo: 1 }]);
    expect(await ownerQuery(`SELECT 1 FROM consent_record cr JOIN policy_version pv USING (policy_id, version_no) JOIN policy p ON p.id = pv.policy_id WHERE p.policy_type = 'MARKETING'`)).toHaveLength(1);
    const old = await post([{ purpose: 'MARKETING', versionNo: 9 }]);
    expect(old.status).toBe(422);
    expect(old.body.errors[0]).toMatchObject({ code: 'TERMS_VERSION_OUTDATED', target: 'items[0].versionNo' });
    expect((await post([{ purpose: 'KHAC', versionNo: 1 }])).status).toBe(400);
  });

  it('rút lại mục tùy chọn được; rút lại hai lần thì 409; bản ghi cũ vẫn còn làm bằng chứng', async () => {
    const auth = await bearer(t, 'kh1');
    await t.http().post('/api/v1/me/consents').set('Authorization', auth).send({ items: [{ purpose: 'AI_PERSONALIZATION', versionNo: 1 }] });
    const out = await t.http().post('/api/v1/me/consents/AI_PERSONALIZATION/withdraw').set('Authorization', auth);
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ accepted: false });
    expect(out.body.withdrawnAt).toBeTruthy();
    expect((await t.http().post('/api/v1/me/consents/AI_PERSONALIZATION/withdraw').set('Authorization', auth)).status).toBe(409);
    expect((await t.http().post('/api/v1/me/consents/KHONG_CO/withdraw').set('Authorization', auth)).status).toBe(404);
    expect(await ownerQuery(`SELECT 1 FROM consent_record WHERE withdrawn_at IS NOT NULL`)).toHaveLength(1);
  });

  // ACTIVE_ORDERS_EXIST (KH-03c) kiểm khi có module đơn thuê ở P3; ở đây chỉ kiểm đường rút mục bắt buộc khi không có đơn.
  it('rút mục bắt buộc được khi không còn đơn hiệu lực', async () => {
    const auth = await bearer(t, 'kh2');
    const res = await t.http().post('/api/v1/me/consents/SERVICE_PROCESSING/withdraw').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body.accepted).toBe(false);
  });
});

describe('nhật ký (audit-events)', () => {
  it('Giám đốc chỉ thấy thay đổi chính sách; IT Admin thấy tất cả; khách bị 403; ngày sai thì 400', async () => {
    const gd = await bearer(t, 'gd1');
    await put(gd, 'H', { value: 36 }, '"v1"');
    await t.http().post('/api/v1/terms-versions').set('Authorization', gd).send({ kind: 'RENTAL_TERMS', content: 'Nội dung điều khoản đủ dài hơn hai mươi ký tự.', effectiveFrom: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) });
    await t.http().post('/api/v1/auth/login').send({ identifier: 'kh1@vehicleops.local', password: 'sai-mat-khau-1' });
    await t.http().patch('/api/v1/me').set('Authorization', await bearer(t, 'kh2')).set('If-Match', '"v1"').send({ fullName: 'Ngô Tuấn B' });

    const mine = await t.http().get('/api/v1/audit-events').set('Authorization', gd);
    expect(mine.status).toBe(200);
    expect(Array.isArray(mine.body)).toBe(true);
    expect(new Set(mine.body.map((e: { entityType: string }) => e.entityType))).toEqual(new Set(['PolicyParameter', 'PolicyVersion']));
    const param = mine.body.find((e: { entityType: string }) => e.entityType === 'PolicyParameter');
    expect(param).toMatchObject({ entityId: 'H', from: null, to: '36', actorName: 'Trần Hùng' });
    expect((await t.http().get('/api/v1/audit-events').query({ entityType: 'Account' }).set('Authorization', gd)).body).toEqual([]);

    const it = await t.http().get('/api/v1/audit-events').query({ page: 1, pageSize: 2 }).set('Authorization', await bearer(t, 'it1'));
    expect(it.body.meta).toMatchObject({ page: 1, pageSize: 2 });
    expect(it.body.items).toHaveLength(2);
    expect(it.body.meta.total).toBeGreaterThan(2);
    const accounts = await t.http().get('/api/v1/audit-events').query({ entityType: 'Account,Branch' }).set('Authorization', await bearer(t, 'it1'));
    expect(accounts.body.every((e: { entityType: string }) => ['Account', 'Branch'].includes(e.entityType))).toBe(true);

    expect((await t.http().get('/api/v1/audit-events').set('Authorization', await bearer(t, 'kh1'))).status).toBe(403);
    expect((await t.http().get('/api/v1/audit-events').query({ from: '2026/01/01' }).set('Authorization', gd)).body.errors).toEqual([{ field: 'from', code: 'INVALID_DATE' }]);
  });

  it('ROM chỉ thấy sự kiện của chi nhánh mình', async () => {
    const it = await bearer(t, 'it1');
    await t.http().post('/api/v1/branches').set('Authorization', it).send({ name: 'Chi nhánh Gò Vấp', address: 'Gò Vấp', phone: '0281000010' });
    const rom = await t.http().get('/api/v1/audit-events').set('Authorization', await bearer(t, 'rom1'));
    expect(rom.body.every((e: { entityType: string }) => e.entityType !== 'Branch')).toBe(true);
  });
});
