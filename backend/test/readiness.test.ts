import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OrderCommandsService } from '../src/modules/rental/order-commands.service';
import { ReadinessService } from '../src/modules/inspection/readiness.service';
import { handoverApi, inspectionApi } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { loadConfig } from '../src/platform/config';

let t: Started;
const { api } = inspectionApi(() => t);
const { deliveredOrder, recordedInspection, sign, soonOrder } = handoverApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });
afterAll(async () => { await t.app.close(); });

const vehicle = async (auth: string, id: string) => (await api(auth).get(`/vehicles/${id}`)).body;
const command = async (auth: string, id: string, path: string, body: object = {}) => api(auth).post(`/vehicles/${id}/${path}`, (await vehicle(auth, id)).version, body);
const passing = { C1: true, C2: true, C3: true, C4: true, C5: true, C6: true };
const check = (auth: string, id: string, energyLevel: number, checks: object = {}) => command(auth, id, 'readiness-checks', { confirmed: true, energyLevel, checks: { ...passing, ...checks } });

async function returned() {
  const s = await deliveredOrder();
  const version = (await api(s.nvvh).get(`/rental-orders/${s.orderId}`)).body.version as number;
  expect((await api(s.nvvh).post(`/rental-orders/${s.orderId}/return`, version, { odo: 1200, energyLevel: 20 })).status).toBe(200);
  return s;
}

async function compared() {
  const s = await returned();
  const back = await recordedInspection(s.nvvh, s.orderId, 'RETURN');
  expect((await sign(s.nvvh, back.id, back.version)).status).toBe(200);
  return s;
}

async function cleaning() {
  const s = await compared();
  expect((await command(s.nvvh, s.vehicleId, 'send-to-cleaning')).body.status).toBe('CLEANING');
  return s;
}

describe('quay vòng xe (V07 đến V10, D-44)', () => {
  it('chỉ vệ sinh sau khi đối chiếu', async () => {
    const { nvvh, vehicleId } = await returned();
    expect((await command(nvvh, vehicleId, 'send-to-cleaning')).body.errors).toEqual([{ code: 'INSPECTION_NOT_COMPARED', target: 'inspection' }]);
  });

  it('thiếu hoặc thấp hơn ngưỡng thì xe ở lại; đạt cả sáu thì sẵn sàng và ghi mức đo', async () => {
    const { nvvh, vehicleId, orderId } = await cleaning();
    expect((await api(nvvh).get(`/vehicles/${vehicleId}/readiness-checks`)).body).toMatchObject({ C2: null, C4: true, C5: true, C6: true, detail: { energyMin: 50 } });
    const missing = await command(nvvh, vehicleId, 'readiness-checks', { confirmed: true, checks: passing });
    expect(missing.status).toBe(400);
    expect((await check(nvvh, vehicleId, 30)).body.errors).toEqual([{ code: 'READINESS_CHECK_MISMATCH', target: 'C2' }]);
    const low = await check(nvvh, vehicleId, 30, { C2: false });
    expect(low.body.errors).toEqual([{ code: 'READINESS_CHECK_FAILED', target: 'C2' }]);
    expect((await vehicle(nvvh, vehicleId)).status).toBe('CLEANING');
    expect(await ownerQuery(`SELECT count(*)::int AS n FROM notification WHERE notif_type = 'VEHICLE_ACCESSORY_MISSING' AND ref_id = $1`, [vehicleId])).toEqual([{ n: 0 }]);

    // TC-VEH-020: thiếu phụ kiện bị từ chối, xe vẫn vệ sinh, quản lý chi nhánh được báo và có lưu vết.
    const accessory = await check(nvvh, vehicleId, 80, { C3: false });
    expect(accessory.body.errors).toEqual([{ code: 'READINESS_CHECK_FAILED', target: 'C3' }]);
    expect((await vehicle(nvvh, vehicleId)).status).toBe('CLEANING');
    expect(await ownerQuery(`SELECT count(*)::int AS n FROM notification WHERE notif_type = 'VEHICLE_ACCESSORY_MISSING' AND ref_id = $1`, [vehicleId])).not.toEqual([{ n: 0 }]);
    expect(await ownerQuery(`SELECT count(*)::int AS n FROM audit_event WHERE action = 'READINESS_ACCESSORY_MISSING' AND entity_id = $1`, [vehicleId])).toEqual([{ n: 1 }]);
    expect(await ownerQuery('SELECT count(*)::int AS n FROM readiness_check WHERE vehicle_id = $1', [vehicleId])).toEqual([{ n: 0 }]);

    const done = await check(nvvh, vehicleId, 80);
    expect(done.body).toMatchObject({ result: 'PASSED', failed: [], vehicle: { status: 'AVAILABLE' } });
    expect(await ownerQuery('SELECT rental_order_id, c2_energy FROM readiness_check WHERE vehicle_id = $1', [vehicleId])).toEqual([{ rental_order_id: orderId, c2_energy: true }]);
    expect(await ownerQuery(`SELECT payload->>'energyLevel' AS level FROM audit_event WHERE entity_id = $1 AND payload->>'transition' = 'V09'`, [vehicleId])).toEqual([{ level: '80' }]);
  });

  it('vệ sinh, an toàn không đạt thì sang bảo dưỡng và lập lệnh', async () => {
    const { nvvh, vehicleId } = await cleaning();
    const res = await check(nvvh, vehicleId, 80, { C1: false });
    expect(res.body).toMatchObject({ result: 'FAILED_MAINTENANCE', failed: ['C1'], vehicle: { status: 'MAINTENANCE' }, maintenanceOrderId: expect.any(String) });
    expect(await ownerQuery('SELECT status, readiness_check_id IS NOT NULL AS linked FROM maintenance_order WHERE vehicle_id = $1', [vehicleId])).toEqual([{ status: 'OPEN', linked: true }]);
  });

  it('giấy tờ hết hạn: ngưng khai thác', async () => {
    const { nvvh, vehicleId } = await cleaning();
    await ownerQuery(`UPDATE vehicle_document SET valid_until = current_date - 1 WHERE vehicle_id = $1 AND doc_type = 'LIABILITY_INSURANCE'`, [vehicleId]);
    expect((await check(nvvh, vehicleId, 80, { C6: false })).body).toMatchObject({ result: 'FAILED_DOCUMENTS', vehicle: { status: 'OUT_OF_SERVICE' } });
  });

  it('chuyển thẳng sang bảo dưỡng vì hư hỏng ảnh hưởng an toàn', async () => {
    const { nvvh, vehicleId } = await compared();
    const res = await command(nvvh, vehicleId, 'send-to-maintenance', { reason: 'Phanh sau yếu' });
    expect(res.body).toMatchObject({ status: 'MAINTENANCE', maintenanceOrderId: expect.any(String) });
    expect((await command(nvvh, vehicleId, 'send-to-cleaning')).status).toBe(409);
  });
});

describe('đổi xe và ngưng khai thác', () => {
  it('GD-03 mặc định thuộc danh sách cho phép thay xe', async () => {
    const versions = await ownerQuery(`SELECT policy_id, version_no FROM policy_version JOIN policy ON policy.id = policy_id
      WHERE policy_type = 'RENTAL_TERMS' AND status = 'published'`);
    expect(versions).toHaveLength(1);
    expect(loadConfig(process.env).termsSubstitutionVersions).toContainEqual(versions[0]);
  });

  it('GD-03 ngoài danh sách chặn đổi mẫu dù nội dung giống hệt', async () => {
    const { orderId, vehicleId, rom, nvvh, car, q1, vios, altis } = await soonOrder();
    const gd = await bearer(t, 'gd1');
    const [terms] = await ownerQuery<{ content: string }>(`SELECT content FROM policy_version JOIN policy ON policy.id = policy_id WHERE policy_type = 'RENTAL_TERMS'`);
    const draft = await api(gd).post('/terms-versions', undefined, {
      kind: 'RENTAL_TERMS', content: terms!.content, effectiveFrom: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10),
    });
    expect((await api(gd).post(`/terms-versions/${draft.body.id as string}/publish`, 1)).status).toBe(200);
    await handoverApi(() => t).acceptContract(nvvh, orderId);
    await ownerQuery("UPDATE vehicle SET status = 'OUT_OF_SERVICE' WHERE id = $1", [vehicleId]);
    const other = await car(vios, q1);
    await car(altis, q1);
    const path = `/rental-orders/${orderId}/vehicle-swap`;
    expect((await api(rom).get(path + '-options')).body).toMatchObject({ sameModel: [{ id: other }], otherModels: [] });
    const reason = 'Xe bị tạm ngưng';
    const denied = await api(rom).post(path, 2, { reason, vehicleModelId: altis });
    expect(denied.body.errors).toEqual([{ code: 'SUBSTITUTION_NOT_IN_CONTRACT', target: 'vehicleModelId' }]);
    expect((await api(rom).post(path, 2, { reason, vehicleId: other })).status).toBe(200);
  });

  it('ROM đổi xe đã giữ, chuyển lịch và báo khách một lần', async () => {
    const { orderId, vehicleId, rom, car, q1, vios, altis, nvvh } = await soonOrder();
    const path = `/rental-orders/${orderId}/vehicle-swap`;
    expect(await t.app.get(OrderCommandsService).prepareVehicles()).toBe(1);
    const reason = 'Xe không sẵn sàng';
    expect((await api(nvvh).get(path + '-options')).status).toBe(403);
    expect((await api(rom).post(path, 1, { reason })).status).toBe(409);
    const replacement = await car(vios, q1);
    await car(altis, q1);
    expect((await api(rom).get(path + '-options')).body).toMatchObject({
      sameModel: [{ id: replacement }], otherModels: [{ vehicleModelId: altis, rateDifference: 0 }],
    });
    const swap = () => api(rom).post(path, 1, { vehicleId: replacement, reason });
    expect((await swap()).status).toBe(422);
    await ownerQuery("UPDATE vehicle_document SET valid_until = current_date WHERE vehicle_id = $1 AND doc_type = 'LIABILITY_INSURANCE'", [vehicleId]);
    const responses = await Promise.all([swap(), swap()]);
    expect(responses.map((res) => res.status).sort()).toEqual([200, 412]);
    expect((await vehicle(rom, vehicleId)).status).toBe('AVAILABLE');
    expect((await vehicle(rom, replacement)).status).toBe('RESERVED');
    expect(await ownerQuery('SELECT vehicle_id FROM vehicle_schedule_hold WHERE rental_order_id = $1 AND is_active', [orderId])).toEqual([{ vehicle_id: replacement }]);
    expect(await ownerQuery("SELECT 1 FROM notification WHERE ref_id = $1 AND notif_type = 'VEHICLE_SWAP'", [orderId])).toHaveLength(1);
  });

  it('đổi khác mẫu sau ký giữ giá, cọc và hợp đồng, kiểm GPLX và lập biên bản mới', async () => {
    const { orderId, vehicleId, rom, nvvh, car, q1, altis, vios } = await soonOrder();
    const { acceptContract, verifyRenter, payDeposit, payRental } = handoverApi(() => t);
    await payDeposit(rom, q1, nvvh, orderId);
    await payRental(nvvh, orderId);
    await acceptContract(nvvh, orderId);
    await t.app.get(OrderCommandsService).prepareVehicles();
    const old = await recordedInspection(nvvh, orderId, 'PICKUP');
    const replacement = await car(altis, q1);
    await ownerQuery('UPDATE price_list SET daily_rate = 700000 WHERE model_id = $1', [altis]);
    await ownerQuery("UPDATE vehicle_document SET valid_until = current_date - 1 WHERE vehicle_id = $1 AND doc_type = 'LIABILITY_INSURANCE'", [vehicleId]);
    await t.app.get(ReadinessService).suspendExpired();
    const frozen = () => ownerQuery('SELECT s.*, c.content_hash FROM price_snapshot s JOIN rental_contract c USING(rental_order_id) WHERE s.rental_order_id = $1', [orderId]);
    const before = await frozen();
    const path = `/rental-orders/${orderId}`;
    const swap = async () => api(rom).post(path + '/vehicle-swap', (await api(rom).get(path)).body.version, { vehicleModelId: altis, reason: 'Xe hết hạn bảo hiểm' });
    expect((await api(rom).get(path + '/vehicle-swap-options')).body.otherModels).toEqual([]);
    expect((await swap()).body.code).toBe('NO_VEHICLE_AVAILABLE');
    await ownerQuery('UPDATE price_list SET daily_rate = 900000 WHERE model_id = $1', [altis]);
    expect((await api(rom).get(path + '/vehicle-swap-options')).body.otherModels).toMatchObject([{ rateDifference: 100000 }]);
    expect((await swap()).body.errors).toContainEqual({ code: 'LICENSE_CLASS_INSUFFICIENT', target: 'licenseClass' });
    await verifyRenter(nvvh, orderId);
    expect((await swap()).body).toMatchObject({ status: 'CONFIRMED', vehicleId: replacement });
    expect(await frozen()).toEqual(before);
    expect((await api(nvvh).get(`/inspections/${old.id}`)).body.status).toBe('VOIDED');
    const next = await recordedInspection(nvvh, orderId, 'PICKUP');
    expect((await api(nvvh).get(`/inspections/${next.id}`)).body.handoverVehicle).toContain('Toyota Altis · 51A-000.02');
    expect((await sign(nvvh, next.id, next.version)).status).toBe(200);
    expect((await api(nvvh).get(path)).body.status).toBe('IN_PROGRESS');
    expect(await ownerQuery(`SELECT payload->>'previousModelId' AS old, payload->>'modelId' AS new FROM audit_event
      WHERE entity_id = $1 AND action = 'VEHICLE_SWAP' AND actor_account_id IS NOT NULL`, [orderId])).toEqual([{ old: vios, new: altis }]);
  });

  it('TC-VEH-007: V06 chỉ có lý do thì tạo sự cố và liên kết lưu vết', async () => {
    const { vehicleId, orderId, nvvh } = await deliveredOrder();
    const reason = 'Xe đang bị tạm giữ';
    const suspend = (body: object) => command(nvvh, vehicleId, 'out-of-service', body);
    expect((await suspend({ reason: '     ' })).status).toBe(400);
    expect((await suspend({ reason })).body.status).toBe('OUT_OF_SERVICE');
    expect((await suspend({ reason })).status).toBe(409);
    expect(await ownerQuery(`
      SELECT i.incident_type, i.status, i.source, i.description, o.status AS rental
      FROM incident i JOIN rental_order o ON o.id = i.rental_order_id
      JOIN audit_event a ON a.entity_id = i.vehicle_id::text AND a.payload->>'incidentId' = i.id::text
      WHERE o.id = $1 AND a.action = 'V06' AND i.recorded_by_staff_id = a.actor_account_id`, [orderId]))
      .toEqual([{ incident_type: 'VEHICLE_LOST', status: 'RECORDED', source: 'STAFF', description: reason, rental: 'IN_PROGRESS' }]);
  });

  it('V06 yêu cầu sự cố đúng lượt thuê, giữ đơn mở và từ chối chuyển lại', async () => {
    const { vehicleId, orderId, nvvh, q1 } = await deliveredOrder();
    const suspend = (incidentId: string) => command(nvvh, vehicleId, 'out-of-service', { incidentId, reason: 'Xe bị tạm giữ' });
    expect((await suspend(orderId)).status).toBe(422);
    const [incident] = await ownerQuery<{ id: string }>(`
      INSERT INTO incident(branch_id, vehicle_id, rental_order_id, incident_type, source, severity, priority, status, description, occurred_at)
      VALUES ($1, $2, $3, 'DAMAGE', 'SYSTEM', 'HIGH', 'HIGH', 'RECORDED', 'Xe bị tạm giữ', now()) RETURNING id`, [q1, vehicleId, orderId]);
    expect((await suspend(incident!.id)).body.status).toBe('OUT_OF_SERVICE');
    expect((await suspend(incident!.id)).status).toBe(409);
    const path = `/rental-orders/${orderId}`;
    const version = (await api(nvvh).get(path)).body.version as number;
    expect((await api(nvvh).post(path + '/return', version, { odo: 1200, energyLevel: 50 })).status).toBe(422);
    expect(await ownerQuery('SELECT status FROM rental_order WHERE id = $1', [orderId])).toEqual([{ status: 'IN_PROGRESS' }]);
  });
});

describe('chỉ số và hạn giấy tờ', () => {
  it('số km chỉ tăng', async () => {
    const { vehicleId, nvvh } = await soonOrder();
    const write = async (body: object) => t.http().patch(`/api/v1/vehicles/${vehicleId}/readings`).set('Authorization', nvvh).set('If-Match', `"v${(await vehicle(nvvh, vehicleId)).version as number}"`).send(body);
    expect((await write({ odo: 500, energyLevel: 70 })).body.odo).toBe(500);
    expect((await write({ odo: 499 })).body.errors).toEqual([{ field: 'odo', code: 'LESS_THAN_PREVIOUS' }]);
  });

  it('V13: giấy tờ hết hạn thì tự ngưng khai thác và báo quản lý', async () => {
    const { vehicleId, orderId } = await soonOrder();
    expect(await t.app.get(OrderCommandsService).prepareVehicles()).toBe(1);
    const service = t.app.get(ReadinessService);
    expect(await service.suspendExpired()).toBe(0);
    await ownerQuery(`UPDATE vehicle_document SET valid_until = current_date - 1 WHERE vehicle_id = $1 AND doc_type = 'LIABILITY_INSURANCE'`, [vehicleId]);
    expect(await service.suspendExpired()).toBe(1);
    expect(await ownerQuery(`SELECT payload->'vehicleSwapOrderIds' AS orders FROM audit_event WHERE entity_id = $1 AND payload->>'transition' = 'V13'`, [vehicleId])).toEqual([{ orders: [orderId] }]);
    expect(await service.suspendExpired()).toBe(0);
    expect((await vehicle(await bearer(t, 'rom1'), vehicleId)).status).toBe('OUT_OF_SERVICE');
    expect(await ownerQuery(`SELECT 1 FROM notification WHERE ref_id = $1 AND ref_type = 'RentalOrder' AND notif_type = 'VEHICLE_SWAP_REQUIRED'`, [orderId])).toHaveLength(1);
    expect(await ownerQuery(`SELECT 1 FROM notification WHERE ref_id = $1 AND notif_type = 'VEHICLE_DOCUMENTS_EXPIRED'`, [vehicleId])).toHaveLength(1);
  });

  it('BR-S07: nhắc quản lý trước N ngày, mỗi bản giấy tờ một lần; gia hạn thì thôi nhắc', async () => {
    const { vehicleId } = await soonOrder();
    const service = t.app.get(ReadinessService);
    const reminders = () => ownerQuery(`SELECT n.ref_id FROM notification n JOIN vehicle_document d ON d.id::text = n.ref_id WHERE d.vehicle_id = $1 AND n.notif_type = 'VEHICLE_DOCUMENT_EXPIRING'`, [vehicleId]);
    await ownerQuery(`UPDATE vehicle_document SET valid_until = current_date + 400 WHERE vehicle_id = $1`, [vehicleId]);
    await service.remindExpiring();
    expect(await reminders()).toHaveLength(0);
    // N mặc định 30 ngày: bảo hiểm còn 10 ngày thì nhắc, chạy lại không nhắc thêm.
    await ownerQuery(`UPDATE vehicle_document SET valid_until = current_date + 10 WHERE vehicle_id = $1 AND doc_type = 'LIABILITY_INSURANCE'`, [vehicleId]);
    await service.remindExpiring();
    const first = await reminders();
    expect(first.length).toBeGreaterThan(0);
    await service.remindExpiring();
    expect(await reminders()).toEqual(first);
    // Có bản mới còn hạn xa thì bản cũ không còn được xét.
    await ownerQuery(`INSERT INTO vehicle_document (vehicle_id, doc_type, doc_number, issued_at, valid_until) VALUES ($1, 'LIABILITY_INSURANCE', 'BH-MOI', current_date, current_date + 365)`, [vehicleId]);
    await ownerQuery(`UPDATE vehicle_document SET valid_until = current_date + 5 WHERE vehicle_id = $1 AND doc_type = 'LIABILITY_INSURANCE' AND doc_number <> 'BH-MOI'`, [vehicleId]);
    await service.remindExpiring();
    expect(await reminders()).toEqual(first);
  });
});
