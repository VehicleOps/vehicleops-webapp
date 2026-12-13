import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkedModel, redact } from '../src/modules/ai/rp01';
import { baselineFor } from '../src/modules/incident/baseline';
import { IncidentDisputeService } from '../src/modules/incident/dispute.service';
import { ProposalProcessor } from '../src/modules/incident/proposal.processor';
import { Database } from '../src/platform/database';
import { QUEUES, QueueService } from '../src/platform/queue';
import { handoverApi, inspectionApi, section } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { rentalApi } from './rental-fixtures';

const model = {
  severity: 'HIGH', priority: 'URGENT', suggestedAction: 'Chuyển garage',
  blocksOperation: true, rationale: 'Cản sau bị vỡ sau va chạm.', confidence: 0.9,
};

describe('RP-01 theo luật', () => {
  it.each([
    ['ACCIDENT', [], 'VERY_HIGH', 'MOST_URGENT', true],
    ['VEHICLE_LOST', [], 'VERY_HIGH', 'MOST_URGENT', true],
    ['BREAKDOWN', [], 'HIGH', 'URGENT', true],
    ['DAMAGE', ['AN_TOAN'], 'VERY_HIGH', 'URGENT', true],
    ['DAMAGE', ['NGOAI_THAT'], 'MEDIUM', 'NOT_URGENT', false],
    ['OTHER', [], 'MEDIUM', 'NOT_URGENT', false],
    ['TRAFFIC_VIOLATION', [], 'LOW', 'NOT_URGENT', false],
  ] as const)('T-59: %s %j', (type, groups, severity, priority, blocksOperation) => {
    expect(baselineFor({ type, groups: [...groups], suspended: false })).toMatchObject({ severity, priority, blocksOperation });
  });

  it('loại kết quả dưới mức nền, ngoài danh mục, có tiền hoặc sai kiểu', () => {
    const floor = baselineFor({ type: 'DAMAGE', groups: ['AN_TOAN'], suspended: false });
    const high = { ...model, severity: 'VERY_HIGH', priority: 'MOST_URGENT' };
    expect(checkedModel(high, floor)).toEqual(high);
    for (const invalid of [model, { ...high, priority: 'NOT_URGENT' }, { ...high, blocksOperation: false },
      { ...high, suggestedAction: 'Ghi nhận, khai thác tiếp' }, { ...high, confidence: 1.1 }, { ...high, confidence: '1' },
      { ...high, suggestedDeductionAmount: 1 }, { ...high, suggestedAction: 'Tự duyệt' }, { ...high, rationale: '  ' }]) {
      expect(checkedModel(invalid, floor)).toBeNull();
    }
  });

  it('che tên, điện thoại, email và giấy tờ, giữ mô tả kỹ thuật', () => {
    const cleaned = redact('LÊ  THẢO, Le Thao, 090 123 4567, CCCD 079 204 001 234, pin@example.com, GPLX AB123456. Vỡ cản sau', ['Lê Thảo']);
    expect(cleaned).toContain('Vỡ cản sau');
    expect(cleaned).not.toMatch(/THẢO|Thao|090|079|@|AB123/);
    // Họ tên do người dùng nhập, ký tự đặc biệt của biểu thức chính quy không được làm hỏng tác vụ.
    expect(redact('Khách An {Bình} (A+) báo vỡ đèn', ['An {Bình} (A+)'])).toBe('Khách [họ tên] báo vỡ đèn');
  });
});

describe('I02 và I03 trên PostgreSQL', () => {
  let t: Started;
  beforeAll(async () => { t = await startApp(); });
  beforeEach(async () => { t.clock.reset(); await resetData(t); });
  afterEach(() => { vi.restoreAllMocks(); });
  afterAll(async () => { await t.app.close(); });
  const { api, upload, fill } = inspectionApi(() => t);
  const { deliveredOrder, soonOrder, sign } = handoverApi(() => t);
  const findings = '  Nguyễn Văn đã kiểm tra tại quầy. Lê Thảo 0901234567, test@example.com, CCCD 079204001234, GPLX AB123456.  ';
  const send = async (auth: string, target: object) => {
    const res = await t.http().post('/api/v1/incidents').set('Authorization', auth).set('Idempotency-Key', randomUUID())
      .send({ ...target, type: 'DAMAGE', description: 'Lê Thảo 0901234567 vỡ cản sau' });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const waitForProposal = async (auth: string, path: string) => {
    await expect.poll(async () => (await api(auth).get(path)).body.status, { timeout: 15000 }).toBe('PROPOSAL');
    return api(auth).get(path + '/proposal');
  };
  const configure = () => ownerQuery(`INSERT INTO integration_setting(key, value) VALUES ('llm',
    '{"enabled":true,"vendor":"LOCAL","endpoint":"https://model.invalid/rp01","model":"local-test"}')`);

  it('T-57, T-58, T-62: quyền, ETag, ảnh, lưu bản gốc và che dữ liệu khi gửi AI', async () => {
    const { orderId, vehicleId, nvvh, rom } = await deliveredOrder();
    const kh = await bearer(t, 'kh1');
    const other = await bearer(t, 'nvvh-q3');
    const id = await send(kh, { rentalOrderId: orderId });
    const path = '/incidents/' + id;
    const verify = (token: string, v?: number) => api(token).post(path + '/verify', v, { findings });
    expect((await api(rom).get(path + '/proposal')).status).toBe(404);
    expect((await verify(rom, 1)).status).toBe(403);
    expect((await verify(other, 1)).status).toBe(403);
    expect((await verify(kh, 1)).status).toBe(403);
    expect((await verify(nvvh)).status).toBe(428);
    expect((await verify(nvvh, 2)).status).toBe(412);
    expect((await api(nvvh).post(path + '/verify', 1, { findings: '     ' })).status).toBe(400);
    const file = await upload(nvvh, 'INCIDENT_PHOTO');
    await configure();
    let inTransaction = true;
    const request = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      inTransaction = t.app.get(Database).inTransaction();
      return Promise.resolve(Response.json(model));
    });
    const result = await api(nvvh).post(path + '/verify', 1, { findings, photoFileIds: [file] });
    expect(result.headers.etag).toBe('"v2"');
    expect(result.body).toMatchObject({ status: 'VERIFIED', version: 2, verification: { findings }, photoFileIds: [file], verifyDeadlineAt: null });
    const proposal = await waitForProposal(rom, path);
    expect(proposal.body).toMatchObject({ incidentId: id, aiAvailable: true, modelVersion: 'local-test',
      baseline: { severity: 'MEDIUM' }, ai: model, severity: 'HIGH' });
    expect((await verify(nvvh, 3)).status).toBe(409);
    expect((await api(other).get(path + '/proposal')).status).toBe(403);
    expect((await api(kh).get(path + '/proposal')).status).toBe(403);
    const customer = await api(kh).get(path);
    expect(customer.body).not.toHaveProperty('verification');
    expect(customer.body).not.toHaveProperty('proposal');
    expect(customer.body.photoFileIds).toEqual([]);
    expect((await api(rom).get(path)).body.verification.findings).toBe(findings);
    expect((await api(await bearer(t, 'rom-nvvh')).get(path)).status).toBe(403);
    for (const token of ['it1', 'gd1']) {
      const auth = await bearer(t, token);
      expect((await api(auth).get(path)).status).toBe(403);
      const log = await api(auth).get('/audit-events');
      expect(log.status).toBe(200);
      expect(log.text).not.toMatch(/findings|kiểm tra tại quầy/);
    }
    expect(await ownerQuery(`SELECT payload->>'findings' AS findings FROM audit_event WHERE entity_id=$1 AND action='VERIFY'`, [id])).toEqual([{ findings }]);
    await t.app.get(ProposalProcessor).process({ incidentId: id, version: 2 });
    expect(request).toHaveBeenCalledTimes(1);
    expect(await ownerQuery('SELECT status FROM vehicle WHERE id=$1', [vehicleId])).toEqual([{ status: 'IN_USE' }]);
    expect(await ownerQuery(`SELECT payload->>'transition' AS code FROM audit_event WHERE entity_id=$1 ORDER BY entity_version`, [id]))
      .toEqual([{ code: 'I01' }, { code: 'I02' }, { code: 'I03' }]);
    const snapshots = await ownerQuery('SELECT input_snapshot FROM ai_proposal WHERE incident_id=$1', [id]);
    expect(snapshots).toHaveLength(1);
    expect(inTransaction).toBe(false);
    const body = request.mock.calls[0]![1]!.body;
    expect(typeof body).toBe('string');
    expect(body).not.toMatch(/Lê Thảo|Nguyễn Văn|0901234567|test@example|079204001234|AB123456|photoFileIds/);
    const sent = JSON.parse(body as string) as { input: { findings: string } };
    expect(sent.input.findings).toContain('kiểm tra tại quầy');
    expect(snapshots).toEqual([{ input_snapshot: sent.input }]);
  });

  it('T-59: máy chủ mô hình không phản hồi thì vẫn tạo mức nền từng loại, kể cả V06', async () => {
    const { nvvh, vehicleId } = await deliveredOrder();
    await configure();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('Quá hạn', 'TimeoutError'));
    const cases = [
      ['ACCIDENT', 'VERY_HIGH', 'MOST_URGENT', true],
      ['VEHICLE_LOST', 'VERY_HIGH', 'MOST_URGENT', true],
      ['BREAKDOWN', 'HIGH', 'URGENT', true],
      ['DAMAGE', 'MEDIUM', 'NOT_URGENT', false],
      ['OTHER', 'MEDIUM', 'NOT_URGENT', false],
      ['TRAFFIC_VIOLATION', 'LOW', 'NOT_URGENT', false],
      ['OTHER', 'VERY_HIGH', 'MOST_URGENT', true],
    ] as const;
    const ids: string[] = [];
    for (const [type] of cases) {
      const id = await send(nvvh, { vehicleId });
      ids.push(id);
      // Vi phạm chỉ được tạo từ đối soát, không đi qua POST /incidents.
      await ownerQuery('UPDATE incident SET incident_type=$2 WHERE id=$1', [id, type]);
    }
    const vehiclePath = '/vehicles/' + vehicleId;
    const version = (await api(nvvh).get(vehiclePath)).body.version as number;
    expect((await api(nvvh).post(vehiclePath + '/out-of-service', version, { incidentId: ids.at(-1)!.toUpperCase(), reason: 'Xe bị tạm giữ' })).status).toBe(200);
    for (const id of ids) {
      const path = '/incidents/' + id;
      const current = await api(nvvh).get(path);
      expect((await api(nvvh).post(path + '/verify', current.body.version, { findings })).status).toBe(200);
    }
    await expect.poll(async () => (await ownerQuery('SELECT id FROM ai_proposal')).length, { timeout: 20000 }).toBe(cases.length);
    for (const [index, id] of ids.entries()) {
      const [, severity, priority, blocksOperation] = cases[index]!;
      const proposal = await api(nvvh).get('/incidents/' + id + '/proposal');
      expect(proposal.body).toMatchObject({ severity, priority, blocksOperation, ai: null, generatedBy: 'RULES' });
    }
  });

  it('T-60, T-62: hỏng phanh khi trả xe, C4 chưa đạt và I03 không tác động xe hay tiền', async () => {
    const { orderId, vehicleId, nvvh, rom } = await deliveredOrder();
    const orderPath = '/rental-orders/' + orderId;
    const version = (await api(nvvh).get(orderPath)).body.version as number;
    expect((await api(nvvh).post(orderPath + '/return', version, { odo: 1200, energyLevel: 40 })).status).toBe(200);
    const inspection = randomUUID();
    const path = '/inspections/' + inspection;
    await api(nvvh).put(path, { rentalOrderId: orderId, type: 'RETURN' });
    await fill(nvvh, inspection);
    const photo = await upload(nvvh);
    const damage = await api(nvvh).put(path + '/sections/AN_TOAN', section('AN_TOAN', [photo], {
      items: [{ code: 'PHANH', condition: 'DAMAGED', note: 'Phanh hỏng' }],
    }));
    const submit = await api(nvvh).post(path + '/submit', damage.body.version);
    expect([damage.status, submit.status]).toEqual([200, 200]);
    const signed = await sign(nvvh, inspection, submit.body.version);
    const incident = '/incidents/' + (signed.body.incidentIds[0] as string);
    const state = () => ownerQuery(`SELECT v.status, v.version, to_jsonb(d) AS deposit,
      (SELECT count(*) FROM payment WHERE rental_order_id=$1) AS payments,
      (SELECT count(*) FROM order_charge WHERE rental_order_id=$1) AS charges
      FROM vehicle v JOIN deposit d ON d.rental_order_id=$1 WHERE v.id=$2`, [orderId, vehicleId]);
    const before = await state();
    expect(before).toHaveLength(1);
    expect((await api(nvvh).post(incident + '/verify', 1, { findings })).status).toBe(200);
    const proposal = await waitForProposal(rom, incident);
    expect(proposal.body.baseline).toMatchObject({ severity: 'VERY_HIGH', priority: 'URGENT', blocksOperation: true });
    expect((await api(nvvh).get('/vehicles/' + vehicleId + '/readiness-checks')).body.C4).toBe(false);
    expect(await state()).toEqual(before);
  });

  it.each(['LOP', 'DEN'])('D-51: hỏng %s ghi ở nhóm ngoại thất vẫn thuộc nhóm an toàn', async (code) => {
    const { orderId, nvvh, rom } = await deliveredOrder();
    const orderPath = '/rental-orders/' + orderId;
    const version = (await api(nvvh).get(orderPath)).body.version as number;
    await api(nvvh).post(orderPath + '/return', version, { odo: 1200, energyLevel: 40 });
    const inspection = randomUUID();
    const path = '/inspections/' + inspection;
    await api(nvvh).put(path, { rentalOrderId: orderId, type: 'RETURN' });
    const { photos } = await fill(nvvh, inspection);
    const damage = await api(nvvh).put(path + '/sections/NGOAI_THAT', section('NGOAI_THAT', photos.slice(1), {
      items: [{ code, condition: 'DAMAGED', note: 'Bị vỡ' }],
    }));
    const submit = await api(nvvh).post(path + '/submit', damage.body.version);
    expect([damage.status, submit.status]).toEqual([200, 200]);
    const signed = await sign(nvvh, inspection, submit.body.version);
    expect(signed.status).toBe(200);
    const incident = '/incidents/' + (signed.body.incidentIds[0] as string);
    expect((await api(nvvh).post(incident + '/verify', 1, { findings })).status).toBe(200);
    const proposal = await waitForProposal(rom, incident);
    expect(proposal.body.baseline).toMatchObject({ severity: 'VERY_HIGH', priority: 'URGENT', blocksOperation: true });
  });

  // Trả xe có đèn vỡ, sự cố đã tới PROPOSAL, cọc 5.000.000 đang giữ toàn bộ (D-43).
  const damagedReturn = async () => {
    const s = await deliveredOrder();
    const orderPath = '/rental-orders/' + s.orderId;
    const version = (await api(s.nvvh).get(orderPath)).body.version as number;
    await api(s.nvvh).post(orderPath + '/return', version, { odo: 1200, energyLevel: 40 });
    const inspection = randomUUID();
    const path = '/inspections/' + inspection;
    await api(s.nvvh).put(path, { rentalOrderId: s.orderId, type: 'RETURN' });
    const { photos } = await fill(s.nvvh, inspection);
    const damage = await api(s.nvvh).put(path + '/sections/NGOAI_THAT', section('NGOAI_THAT', photos.slice(1), {
      items: [{ code: 'DEN', condition: 'DAMAGED', note: 'Bị vỡ' }],
    }));
    const submit = await api(s.nvvh).post(path + '/submit', damage.body.version);
    const signed = await sign(s.nvvh, inspection, submit.body.version);
    expect(signed.status).toBe(200);
    const incidentId = signed.body.incidentIds[0] as string;
    const incident = '/incidents/' + incidentId;
    await api(s.nvvh).post(incident + '/verify', 1, { findings });
    await waitForProposal(s.rom, incident);
    return { ...s, incidentId, incident };
  };
  const deposit = async (orderId: string) => (await ownerQuery(`SELECT status, deducted_amount::int AS deducted, holdback_amount::int AS holdback,
    debt_amount::int AS debt FROM deposit WHERE rental_order_id=$1`, [orderId]))[0];
  const adjust = (deductionAmount: number) => ({ decision: 'ADJUST', deductionAmount, reason: 'Theo báo giá garage' });

  it.each([0, 3])('T-69: chốt mất xe sau %s ngày vẫn dừng phí trễ ở lúc ghi nhận', async (days) => {
    const { orderId, vehicleId } = await deliveredOrder();
    t.clock.advance(5 * 24 * 60);
    const staff = await bearer(t, 'nvvh-q1');
    const manager = await bearer(t, 'rom1');
    const path = '/vehicles/' + vehicleId;
    const version = (await api(staff).get(path)).body.version as number;
    expect((await api(staff).post(path + '/out-of-service', version, { reason: 'Mất xe khi thuê' })).status).toBe(200);
    const [row] = await ownerQuery<{ id: string; occurred_at: Date }>('SELECT id, occurred_at FROM incident WHERE rental_order_id=$1', [orderId]);
    const incident = '/incidents/' + row!.id;
    expect((await api(staff).post(incident + '/verify', 1, { findings })).status).toBe(200);
    await waitForProposal(manager, incident);
    t.clock.advance(days * 24 * 60);
    const decider = await bearer(t, 'rom1');
    expect((await api(decider).post(incident + '/decision', 3, { ...adjust(0), blocksOperation: true, unrecoverable: true })).status).toBe(200);
    const [order] = await ownerQuery<{ actual_return_at: Date; return_at: Date }>('SELECT actual_return_at, return_at FROM rental_order WHERE id=$1', [orderId]);
    expect(order!.actual_return_at).toEqual(row!.occurred_at);
    const [audit] = await ownerQuery<{ hours: number }>(`SELECT (payload->>'lateHours')::int AS hours FROM audit_event WHERE entity_id=$1 AND action='RETURN'`, [orderId]);
    const lateMinutes = (row!.occurred_at.getTime() - order!.return_at.getTime()) / 60_000;
    expect(lateMinutes).toBeGreaterThan(60);
    expect(audit!.hours).toBeGreaterThan(0);
    expect(audit!.hours * 60).toBeLessThan(lateMinutes + 24 * 60);
  });

  it.each([false, true])('D-49 chỉ chốt mất xe khi chưa thu hồi, đã thu hồi %s', async (recovered) => {
    const { orderId, vehicleId, nvvh, rom } = await deliveredOrder();
    const path = '/vehicles/' + vehicleId;
    const version = (await api(nvvh).get(path)).body.version as number;
    expect((await api(nvvh).post(path + '/out-of-service', version, { reason: 'Mất xe khi thuê' })).status).toBe(200);
    const [row] = await ownerQuery('SELECT id FROM incident WHERE rental_order_id=$1', [orderId]);
    const incident = '/incidents/' + String(row!.id);
    expect((await api(nvvh).post(incident + '/verify', 1, { findings })).status).toBe(200);
    await waitForProposal(rom, incident);
    if (recovered) expect((await api(rom).post(path + '/recover', version + 1)).status).toBe(200);
    const command = { ...adjust(6000000), blocksOperation: true, unrecoverable: true };
    const result = await api(rom).post(incident + '/decision', 3, command);
    if (recovered) {
      expect(result.status).toBe(422);
      expect(await deposit(orderId)).toMatchObject({ status: 'HELD' });
      return;
    }
    expect(result.status).toBe(200);
    expect(result.body.decision.unrecoverable).toBe(true);
    expect(await deposit(orderId)).toMatchObject({ status: 'DEBT' });
    expect(await ownerQuery(`SELECT status, actual_return_at IS NOT NULL AS returned FROM rental_order WHERE id=$1`, [orderId]))
      .toEqual([{ status: 'OPERATIONALLY_CLOSED', returned: true }]);
    expect((await api(rom).get(path)).body).toMatchObject({ unrecoverable: true, status: 'OUT_OF_SERVICE' });
    expect((await api(rom).post(path + '/restore', version + 2)).status).toBe(409);
    expect((await api(rom).post(path + '/retire', version + 2)).status).toBe(200);
    expect((await api(rom).post(incident + '/decision', 3, command)).status).toBe(412);
  });

  it('T-07, T-12, T-52: I04 kiểm quyền và dữ liệu, khấu trừ cọc đang giữ, xe còn chờ sửa', async () => {
    const { orderId, vehicleId, incidentId, incident, nvvh, rom } = await damagedReturn();
    expect(await deposit(orderId)).toEqual({ status: 'HOLDBACK', deducted: 0, holdback: 5000000, debt: 0 });
    const decide = (auth: string, v: number | undefined, body: object) => api(auth).post(incident + '/decision', v, body);
    expect((await api(rom).get(incident)).body.allowedActions).toEqual(['decision']);
    expect((await decide(nvvh, 3, { decision: 'APPROVE' })).status).toBe(403);
    expect((await decide(rom, undefined, { decision: 'APPROVE' })).status).toBe(428);
    expect((await decide(rom, 2, { decision: 'APPROVE' })).status).toBe(412);
    expect((await decide(rom, 3, { decision: 'APPROVE', deductionAmount: 1 })).status).toBe(400);
    expect((await decide(rom, 3, { decision: 'ADJUST', deductionAmount: 1 })).status).toBe(400);
    expect((await decide(rom, 3, { decision: 'REJECT', reason: 'Không đúng' })).status).toBe(400);
    expect((await decide(rom, 3, adjust(-1))).status).toBe(400);

    const results = await Promise.all([decide(rom, 3, adjust(2000000)), decide(rom, 3, adjust(2000000))]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 412]);
    const done = results.find((r) => r.status === 200)!;
    expect(done.body).toMatchObject({ status: 'PROCESSED', version: 4, allowedActions: [], severity: 'VERY_HIGH',
      decision: { decision: 'ADJUST', deductionAmount: 2000000, blocksOperation: true, reason: 'Theo báo giá garage' } });
    expect((await decide(rom, 4, { decision: 'APPROVE' })).status).toBe(409);
    expect(await deposit(orderId)).toEqual({ status: 'HOLDBACK', deducted: 2000000, holdback: 1500000, debt: 0 });
    expect((await api(nvvh).get('/rental-orders/' + orderId + '/deposit')).body.deductions)
      .toContainEqual(expect.objectContaining({ kind: 'INCIDENT', amount: 2000000, status: 'APPLIED' }));
    expect(await ownerQuery('SELECT decision FROM ai_proposal')).toEqual([{ decision: 'ADJUST' }]);
    expect(await ownerQuery('SELECT status FROM incident_assignment WHERE incident_id=$1', [incidentId])).toEqual([{ status: 'ASSIGNED' }]);
    expect(await ownerQuery(`SELECT content FROM notification WHERE notif_type='INCIDENT_RESULT'`))
      .toEqual([{ content: 'Sự cố đã được xử lý, khoản khấu trừ 2.000.000 đ.' }]);
    const readiness = () => api(nvvh).get('/vehicles/' + vehicleId + '/readiness-checks');
    expect((await readiness()).body).toMatchObject({ C4: false, detail: { openIncidentIds: [incidentId] } });
    await ownerQuery(`INSERT INTO maintenance_order(vehicle_id, incident_id, created_by_staff_id, reason, mode, status, opened_at, completed_at, completed_odometer)
      SELECT vehicle_id, id, verified_by_staff_id, 'Thay đèn', 'INTERNAL', 'COMPLETED', now(), now(), 1200 FROM incident WHERE id=$1`, [incidentId]);
    expect((await readiness()).body.C4).toBe(true);
  });

  it('M01 từ sự cố đến M05: hoàn tất lệnh thì xe qua được kiểm tra sẵn sàng', async () => {
    const { vehicleId, incidentId, incident, nvvh, rom } = await damagedReturn();
    expect((await api(rom).post(incident + '/decision', 3, { decision: 'APPROVE' })).status).toBe(200);
    const readiness = () => api(nvvh).get('/vehicles/' + vehicleId + '/readiness-checks');
    expect((await readiness()).body.C4).toBe(false);
    // Sự cố thứ hai của cùng lần nhận xe, cũng chặn khai thác.
    const second = await t.http().post('/api/v1/incidents').set('Authorization', nvvh).set('Idempotency-Key', randomUUID())
      .send({ vehicleId, type: 'ACCIDENT', description: 'Phát hiện thêm nứt cản sau' });
    const other = '/incidents/' + (second.body.id as string);
    await api(nvvh).post(other + '/verify', 1, { findings });
    await waitForProposal(rom, other);
    expect((await api(rom).post(other + '/decision', 3, { decision: 'APPROVE' })).status).toBe(200);

    const created = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Thay đèn' });
    expect(created.body).toMatchObject({ source: 'INCIDENT', incidentId, vehicleStatus: 'MAINTENANCE' });
    const path = '/maintenance-orders/' + (created.body.id as string);
    // T-65: lịch giữ bảo dưỡng bắt đầu khi hết khoảng đệm của lượt vừa trả.
    expect(await ownerQuery(`SELECT m.start_at = r.end_at AS follows FROM vehicle_schedule_hold m
      JOIN vehicle_schedule_hold r ON r.vehicle_id = m.vehicle_id AND r.rental_order_id IS NOT NULL AND r.is_active
      WHERE m.vehicle_id = $1 AND m.maintenance_order_id IS NOT NULL`, [vehicleId])).toEqual([{ follows: true }]);
    expect((await api(nvvh).post(path + '/start', 1)).body.errors).toEqual([{ code: 'NOT_ASSIGNED', target: 'maintenanceOrder' }]);
    const [staff] = await ownerQuery<{ id: string }>(`SELECT id FROM account WHERE email='nvvh-q1@vehicleops.local'`);
    const assigned = await api(rom).post(path + '/assign', 1, { assigneeId: staff!.id });
    expect(assigned.status).toBe(200);
    const started = await api(nvvh).post(path + '/start', assigned.body.version);
    expect(started.status).toBe(200);
    expect((await api(nvvh).post(path + '/complete', assigned.body.version, { result: 'Đã thay đèn', odo: 1200 })).status).toBe(412);
    expect((await api(nvvh).post(path + '/complete', started.body.version, { result: 'Đã thay đèn', odo: 1 })).body.errors)
      .toEqual([{ code: 'LESS_THAN_PREVIOUS', field: 'odo' }]);
    const done = await api(nvvh).post(path + '/complete', started.body.version, { result: 'Đã thay đèn', odo: 1200 });
    expect(done.body).toMatchObject({ status: 'COMPLETED', vehicleStatus: 'CLEANING', odo: 1200 });

    expect((await readiness()).body).toMatchObject({ C4: false, C5: true, detail: { openIncidentIds: [second.body.id] } });
    const next = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Hàn cản' });
    expect(next.body).toMatchObject({ incidentId: second.body.id, consecutive: 1 });
    const nextPath = '/maintenance-orders/' + (next.body.id as string);
    const given = await api(rom).post(nextPath + '/assign', 1, { assigneeId: staff!.id });
    const going = await api(nvvh).post(nextPath + '/start', given.body.version);
    expect((await api(nvvh).post(nextPath + '/complete', going.body.version, { result: 'Đã hàn cản', odo: 1200 })).status).toBe(200);
    // T-67: sự cố ghi thêm sau khi đã sửa nhưng cùng lần nhận lại không tính là liên tiếp.
    const [rental] = await ownerQuery<{ id: string }>('SELECT rental_order_id AS id FROM incident WHERE id=$1', [incidentId]);
    const third = await t.http().post('/api/v1/incidents').set('Authorization', nvvh).set('Idempotency-Key', randomUUID())
      .send({ rentalOrderId: rental!.id, vehicleId, type: 'ACCIDENT', description: 'Thêm vết nứt gương' });
    const last = '/incidents/' + (third.body.id as string);
    await api(nvvh).post(last + '/verify', 1, { findings });
    await waitForProposal(rom, last);
    expect((await api(rom).post(last + '/decision', 3, { decision: 'APPROVE' })).status).toBe(200);
    const again = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Thay gương' });
    expect(again.body).toMatchObject({ incidentId: third.body.id, consecutive: 1, needsRomAttention: false });
    expect(await ownerQuery('SELECT count(*)::int AS chained FROM maintenance_order WHERE previous_order_id IS NOT NULL')).toEqual([{ chained: 0 }]);
    const againPath = '/maintenance-orders/' + (again.body.id as string);
    const handed = await api(rom).post(againPath + '/assign', 1, { assigneeId: staff!.id });
    const working = await api(nvvh).post(againPath + '/start', handed.body.version);
    expect((await api(nvvh).post(againPath + '/complete', working.body.version, { result: 'Đã thay gương', odo: 1200 })).status).toBe(200);
    expect((await readiness()).body).toMatchObject({ C4: true, C5: true });
    const version = (await api(nvvh).get('/vehicles/' + vehicleId)).body.version as number;
    const checked = await api(nvvh).post('/vehicles/' + vehicleId + '/readiness-checks', version,
      { confirmed: true, energyLevel: 80, checks: { C1: true, C2: true, C3: true, C4: true, C5: true, C6: true } });
    expect(checked.body).toMatchObject({ result: 'PASSED', vehicle: { status: 'AVAILABLE' } });
  });

  // Sự cố đã quyết định khấu trừ, khách đăng nhập để khiếu nại.
  const processed = async (deduction: number) => {
    const s = await damagedReturn();
    expect((await api(s.rom).post(s.incident + '/decision', 3, adjust(deduction))).status).toBe(200);
    return { ...s, kh: await bearer(t, 'kh1') };
  };

  it('I05, I06: khách khiếu nại, quản lý chỉ được giảm; phần giảm được hoàn', async () => {
    const { orderId, incidentId, incident, kh, rom, nvvh } = await processed(2000000);
    const before = (await api(kh).get(incident)).body;
    expect(before).toMatchObject({ status: 'PROCESSED', version: 4, allowedActions: ['accept', 'dispute'], canDispute: true, dispute: null, result: { deductionAmount: 2000000, message: 'Sự cố đã được xử lý, khoản khấu trừ 2.000.000 đ.' } });
    const send = (auth: string, v: number | undefined, body: object) => api(auth).post(incident + '/disputes', v, body);
    const reason = 'Đèn đã nứt từ lúc nhận xe';
    expect((await send(kh, undefined, { reason })).status).toBe(428);
    expect((await send(kh, 4, { reason: 'Sai' })).status).toBe(400);
    expect((await send(await bearer(t, 'kh2'), 4, { reason })).status).toBe(403);
    expect((await send(rom, 4, { reason })).status).toBe(403);

    const photo = await upload(kh, 'INCIDENT_PHOTO');
    const results = await Promise.all([send(kh, 4, { reason, photoFileIds: [photo] }), send(kh, 4, { reason, photoFileIds: [photo] })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 412]);
    expect((await api(kh).get(incident)).body).toMatchObject({ status: 'DISPUTED', allowedActions: [], dispute: { status: 'OPEN', reason } });
    const open = (await api(rom).get(incident)).body;
    expect(open).toMatchObject({ allowedActions: ['resolve'], disputes: [{ reason, status: 'OPEN', photoFileIds: [photo] }] });

    const resolve = (auth: string, body: object) => api(auth).post(incident + '/resolve', open.version, body);
    expect((await resolve(nvvh, { outcome: 'UPHOLD' })).status).toBe(403);
    expect((await resolve(rom, { outcome: 'ADJUST' })).status).toBe(400);
    expect((await resolve(rom, { outcome: 'ADJUST', newAmount: 2000001 })).body.errors).toEqual([{ code: 'AMOUNT_INCREASE_NOT_ALLOWED', target: 'newAmount' }]);
    const done = await resolve(rom, { outcome: 'ADJUST', newAmount: 500000, customerMessage: 'Giảm vì vết nứt có từ trước' });
    expect(done.body).toMatchObject({ status: 'CLOSED', allowedActions: [], decision: { deductionAmount: 500000 }, disputes: [{ status: 'RESOLVED', resolvedByName: 'Phạm Long' }] });
    expect(await deposit(orderId)).toEqual({ status: 'HOLDBACK', deducted: 500000, holdback: 1500000, debt: 0 });
    expect((await api(nvvh).get('/rental-orders/' + orderId + '/deposit')).body.pendingCashRefund).toBe(3000000);
    expect((await api(kh).get(incident)).body).toMatchObject({ dispute: { status: 'RESOLVED', response: 'Giảm vì vết nứt có từ trước' }, result: { deductionAmount: 500000 } });
    expect(await ownerQuery('SELECT decision FROM complaint WHERE incident_id=$1', [incidentId])).toEqual([{ decision: 'ADJUST' }]);
    expect(await ownerQuery(`SELECT count(*)::int AS n FROM notification WHERE notif_type IN ('INCIDENT_DISPUTED', 'DISPUTE_RESULT')`)).toEqual([{ n: 2 }]);
  });

  it('I06 khi còn công nợ: giảm nợ chưa trả trước, phần còn lại trả từ số đã khấu trừ; BR-S14', async () => {
    const { orderId, incidentId, incident, kh, rom } = await processed(6000000);
    expect((await api(kh).post(incident + '/disputes', 4, { reason: 'Mức đền quá cao' })).status).toBe(201);
    await ownerQuery(`UPDATE incident SET verified_by_staff_id=(SELECT id FROM account WHERE email='rom1@vehicleops.local') WHERE id=$1`, [incidentId]);
    const own = (await api(rom).get(incident)).body;
    expect(own).toMatchObject({ allowedActions: [], blockedActions: ['CONFLICT_OF_DUTY'] });
    expect((await api(rom).post(incident + '/resolve', own.version, { outcome: 'UPHOLD' })).status).toBe(403);
    await ownerQuery(`UPDATE incident SET verified_by_staff_id=(SELECT id FROM account WHERE email='nvvh-q1@vehicleops.local') WHERE id=$1`, [incidentId]);
    const version = (await api(rom).get(incident)).body.version as number;
    expect((await api(rom).post(incident + '/resolve', version, { outcome: 'ADJUST', newAmount: 4000000 })).status).toBe(200);
    expect(await deposit(orderId)).toEqual({ status: 'DEBT', deducted: 4000000, holdback: 0, debt: 0 });
  });

  it('TC-INC-008, TC-INC-011: chấp nhận thì đóng; quá K ngày không khiếu nại được và tự đóng', async () => {
    const first = await processed(0);
    expect((await api(first.kh).post(first.incident + '/accept', 4)).body).toMatchObject({ status: 'CLOSED', allowedActions: [] });
    expect((await api(first.kh).post(first.incident + '/disputes', 5, { reason: 'Đổi ý rồi' })).status).toBe(409);

    await resetData(t);
    const { incidentId, incident } = await processed(0);
    const service = t.app.get(IncidentDisputeService);
    t.clock.advance(7 * 24 * 60 - 1);
    expect(await service.closeExpired()).toBe(0);
    expect((await api(await bearer(t, 'kh1')).get(incident)).body.canDispute).toBe(true);
    t.clock.advance(2);
    const late = await api(await bearer(t, 'kh1')).post(incident + '/disputes', 4, { reason: 'Khiếu nại muộn' });
    expect([late.status, late.body.errors]).toEqual([422, [{ code: 'DISPUTE_WINDOW_EXPIRED', target: 'incident' }]]);
    expect(await service.closeExpired()).toBe(1);
    expect(await ownerQuery('SELECT status FROM incident WHERE id=$1', [incidentId])).toEqual([{ status: 'CLOSED' }]);
  });

  it('Hộp thư và Việc hôm nay theo vòng đời sự cố và công nợ', async () => {
    const { incidentId, incident, nvvh, rom } = await damagedReturn();
    const inbox = async (auth: string) => (await api(auth).get('/decision-inbox')).body.items as { type: string; entityId: string; priority: string }[];
    expect(await inbox(rom)).toMatchObject([{ type: 'AI_PROPOSAL', entityId: incidentId }]);
    expect((await api(rom).post(incident + '/decision', 3, adjust(6000000))).status).toBe(200);
    expect(await inbox(rom)).toEqual([]);
    expect((await api(nvvh).get('/work-queue')).body).toMatchObject({ incidentActions: [{ incidentId }], settlements: [{ status: 'OPERATIONALLY_CLOSED' }] });
    const kh = await bearer(t, 'kh1');
    expect((await api(kh).post(incident + '/disputes', 4, { reason: 'Mức đền quá cao' })).status).toBe(201);
    expect(await inbox(rom)).toMatchObject([{ type: 'DISPUTE', entityId: incidentId }]);
    expect((await api(kh).get('/notifications')).body.items.map((n: { link: string }) => n.link)).toContain('/su-co/' + incidentId);
    expect((await api(rom).post(incident + '/resolve', 5, { outcome: 'UPHOLD' })).status).toBe(200);
    t.clock.advance(16 * 24 * 60);
    expect(await inbox(await bearer(t, 'rom1'))).toMatchObject([{ type: 'OVERDUE_DEBT', priority: 'NOT_URGENT' }]);
  });

  it('D07, D13: vượt khoản giữ thành công nợ, sự cố sau cộng thêm nợ', async () => {
    const { orderId, vehicleId, incident, nvvh, rom } = await damagedReturn();
    expect((await api(rom).post(incident + '/decision', 3, adjust(6000000))).status).toBe(200);
    expect(await deposit(orderId)).toEqual({ status: 'DEBT', deducted: 5000000, holdback: 0, debt: 1000000 });
    const res = await t.http().post('/api/v1/incidents').set('Authorization', nvvh).set('Idempotency-Key', randomUUID())
      .send({ rentalOrderId: orderId, vehicleId, type: 'DAMAGE', description: 'Phát hiện thêm vết xước' });
    expect(res.status).toBe(201);
    const second = '/incidents/' + (res.body.id as string);
    await api(nvvh).post(second + '/verify', 1, { findings });
    await waitForProposal(rom, second);
    expect((await api(rom).post(second + '/decision', 3, adjust(500000))).status).toBe(200);
    expect(await deposit(orderId)).toEqual({ status: 'DEBT', deducted: 5000000, holdback: 0, debt: 1500000 });
  });

  it('T-12: người vừa xác minh vừa là ROM không được quyết định; sự cố không gắn đơn không khấu trừ được', async () => {
    const { vehicleId, nvvh, rom } = await soonOrder();
    const id = await send(nvvh, { vehicleId });
    const incident = '/incidents/' + id;
    await api(nvvh).post(incident + '/verify', 1, { findings });
    await waitForProposal(rom, incident);
    await ownerQuery('UPDATE incident SET rental_order_id=NULL WHERE id=$1', [id]);
    const blocked = await api(rom).post(incident + '/decision', 3, adjust(1000));
    expect(blocked.body.errors).toEqual([{ code: 'NO_RENTAL_ORDER', target: 'deductionAmount' }]);
    await ownerQuery(`UPDATE incident SET verified_by_staff_id=(SELECT id FROM account WHERE email='rom1@vehicleops.local') WHERE id=$1`, [id]);
    expect((await api(rom).get(incident)).body).toMatchObject({ allowedActions: [], blockedActions: ['CONFLICT_OF_DUTY'] });
    const own = await api(rom).post(incident + '/decision', 3, { decision: 'APPROVE' });
    expect([own.status, own.body.errors]).toEqual([403, [{ code: 'CONFLICT_OF_DUTY' }]]);
  });

  it.each(['off', 'timeout', 'invalid', 'unconfigured'])('TC-INC-004: %s dùng luật, hai xác minh đồng thời chỉ một lần thành công', async (mode) => {
    const { vehicleId, nvvh } = await soonOrder();
    const id = await send(nvvh, { vehicleId });
    const path = '/incidents/' + id;
    if (mode !== 'unconfigured') await configure();
    if (mode === 'off') await rentalApi(() => t).setParameter('RP01_ENABLED', 0);
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      if (mode === 'timeout') return Promise.reject(new DOMException('Quá hạn', 'TimeoutError'));
      return Promise.resolve(Response.json({ severity: 'LOW' }));
    });
    const verify = () => api(nvvh).post(path + '/verify', 1, { findings });
    expect((await Promise.all([verify(), verify()])).map((r) => r.status).sort()).toEqual([200, 412]);
    const proposal = await waitForProposal(nvvh, path);
    expect(proposal.body).toMatchObject({ ai: null, aiAvailable: false, generatedBy: 'RULES', severity: 'MEDIUM' });
    expect(fetch).toHaveBeenCalledTimes(['off', 'unconfigured'].includes(mode) ? 0 : 1);
    expect(await ownerQuery(`SELECT data FROM pgboss.job WHERE name=$1`, [QUEUES.proposal])).toEqual([{ data: { incidentId: id, version: 2 } }]);
  });

  it('giao dịch I02 hủy thì không còn ảnh gắn, lưu vết hay tác vụ', async () => {
    const { vehicleId, nvvh } = await soonOrder();
    const id = await send(nvvh, { vehicleId });
    const file = await upload(nvvh, 'INCIDENT_PHOTO');
    const service = t.app.get(QueueService);
    const sendJob = service.send.bind(service);
    vi.spyOn(service, 'send').mockImplementationOnce(async (name, data, options) => {
      await sendJob(name, data, options);
      throw new Error('Lỗi kiểm thử sau khi xếp hàng');
    });
    const res = await api(nvvh).post('/incidents/' + id + '/verify', 1, { findings, photoFileIds: [file] });
    expect(res.status).toBe(500);
    expect(await ownerQuery('SELECT status, version FROM incident WHERE id=$1', [id])).toEqual([{ status: 'RECORDED', version: 1 }]);
    expect(await ownerQuery(`SELECT * FROM audit_event WHERE entity_id=$1 AND action='VERIFY'`, [id])).toHaveLength(0);
    expect(await ownerQuery('SELECT * FROM incident_evidence WHERE incident_id=$1', [id])).toHaveLength(0);
    expect(await ownerQuery('SELECT * FROM pgboss.job WHERE name=$1', [QUEUES.proposal])).toHaveLength(0);
  });
});
