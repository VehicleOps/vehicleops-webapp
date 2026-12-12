import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ReadinessService } from '../src/modules/inspection/readiness.service';
import { handoverApi, inspectionApi } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';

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

describe('chỉ số và hạn giấy tờ', () => {
  it('số km chỉ tăng', async () => {
    const { vehicleId, nvvh } = await soonOrder();
    const write = async (body: object) => t.http().patch(`/api/v1/vehicles/${vehicleId}/readings`).set('Authorization', nvvh).set('If-Match', `"v${(await vehicle(nvvh, vehicleId)).version as number}"`).send(body);
    expect((await write({ odo: 500, energyLevel: 70 })).body.odo).toBe(500);
    expect((await write({ odo: 499 })).body.errors).toEqual([{ field: 'odo', code: 'LESS_THAN_PREVIOUS' }]);
  });

  it('V13: giấy tờ hết hạn thì tự ngưng khai thác và báo quản lý', async () => {
    const { vehicleId } = await soonOrder();
    const service = t.app.get(ReadinessService);
    expect(await service.suspendExpired()).toBe(0);
    await ownerQuery(`UPDATE vehicle_document SET valid_until = current_date - 1 WHERE vehicle_id = $1 AND doc_type = 'LIABILITY_INSURANCE'`, [vehicleId]);
    expect(await service.suspendExpired()).toBe(1);
    expect(await service.suspendExpired()).toBe(0);
    expect((await vehicle(await bearer(t, 'rom1'), vehicleId)).status).toBe('OUT_OF_SERVICE');
    expect(await ownerQuery(`SELECT 1 FROM notification WHERE ref_id = $1 AND notif_type = 'VEHICLE_DOCUMENTS_EXPIRED'`, [vehicleId])).toHaveLength(1);
  });
});
