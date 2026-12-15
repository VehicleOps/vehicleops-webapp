import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilesService } from '../src/modules/files/files.service';
import { ReturnService } from '../src/modules/rental/return.service';
import { Storage } from '../src/platform/storage';
import { handoverApi, inspectionApi } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { rentalApi } from './rental-fixtures';

let t: Started;
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });
afterAll(async () => { await t.app.close(); });
const { api, upload } = inspectionApi(() => t);
const { deliveredOrder, soonOrder, openShift } = handoverApi(() => t);
const report = (auth: string, data: object, key: string = randomUUID()) => t.http().post('/api/v1/incidents')
  .set('Authorization', auth).set('Idempotency-Key', key).send({ type: 'DAMAGE', description: 'Va quẹt cản sau', ...data });

describe('I01, TC-INC-001', () => {
  it('khách gửi ảnh, phát lại cùng khóa và phân quyền theo đơn, chi nhánh (T-10)', async () => {
    const { orderId, vehicleId, nvvh, rom, q1, q3 } = await deliveredOrder();
    const kh = await bearer(t, 'kh1');
    const other = await bearer(t, 'kh2');
    const away = await bearer(t, 'nvvh-q3');
    const file = await upload(kh, 'INCIDENT_PHOTO');
    const body = { rentalOrderId: orderId, photoFileIds: [file] };
    expect((await report(other, { rentalOrderId: orderId })).status).toBe(403);
    const key = randomUUID();
    const [a, b] = await Promise.all([report(kh, body, key), report(kh, body, key)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body).toEqual(b.body);
    expect(a.body).toMatchObject({ status: 'RECORDED', version: 1, photoFileIds: [file], rentalOrderId: orderId });
    expect((await report(kh, body, key)).headers['idempotent-replayed']).toBe('true');
    expect((await report(kh, { ...body, type: 'OTHER' }, key)).status).toBe(422);
    const id = a.body.id as string;
    const path = '/incidents/' + id;
    const detail = await api(kh).get(path);
    expect(detail.headers.etag).toBe('"v1"');
    for (const field of ['reportedBy', 'vehiclePlate', 'vehicleId', 'branchId', 'priority', 'severity', 'verifyDeadlineAt']) {
      expect(detail.body).not.toHaveProperty(field);
    }
    for (const token of [other, away]) {
      expect((await api(token).get(path)).status).toBe(403);
      expect((await api(token).get('/files/' + file)).status).toBe(403);
      expect((await api(token).get('/incidents')).body.meta.total).toBe(0);
    }
    expect((await api(nvvh).get('/incidents?branchId=' + q3)).status).toBe(403);
    expect((await api(rom).get('/files/' + file)).status).toBe(200);
    const list = await api(nvvh).get('/incidents?status=RECORDED&branchId=' + q1);
    expect(list.body.items).toMatchObject([{ id, branchId: q1, vehicleId, source: 'CUSTOMER', severity: 'UNASSESSED' }]);
    // Lọc nhiều trạng thái phân tách bằng dấu phẩy như các danh sách khác (QT-17 dùng RECORDED,PROCESSED).
    expect((await api(nvvh).get('/incidents?status=RECORDED,PROCESSED&branchId=' + q1)).body.items.map((i: { id: string }) => i.id)).toEqual([id]);
    expect((await api(nvvh).get('/incidents?status=PROCESSED&branchId=' + q1)).body.items).toEqual([]);
    expect(await ownerQuery(`SELECT a.payload->>'transition' AS transition, i.reported_by_customer_id = a.actor_account_id AS owner
      FROM incident i JOIN audit_event a ON a.entity_id = i.id::text WHERE i.id = $1`, [id])).toEqual([{ transition: 'I01', owner: true }]);
  });

  it('T-76: chi tiết sự cố có tên người ghi nhận và xác minh cho nội bộ, khách không có', async () => {
    const { orderId, nvvh, rom } = await deliveredOrder();
    const kh = await bearer(t, 'kh1');
    const id = (await report(kh, { rentalOrderId: orderId })).body.id as string;
    const path = '/incidents/' + id;
    expect((await api(rom).get(path)).body).toMatchObject({ recordedByName: 'Lê Thảo', verifiedByName: null });
    const version = (await api(nvvh).get(path)).body.version as number;
    expect((await api(nvvh).post(path + '/verify', version, { findings: 'Đã kiểm tra xe tại quầy' })).status).toBe(200);
    const asRom = (await api(rom).get(path)).body;
    expect(typeof asRom.verifiedByName).toBe('string');
    expect(asRom.verifiedByName).not.toBe('');
    const asCustomer = (await api(kh).get(path)).body;
    expect(asCustomer).not.toHaveProperty('recordedByName');
    expect(asCustomer).not.toHaveProperty('verifiedByName');
  });

  it('NVVH gửi mã ngoại tuyến, suy ra lượt thuê khi chỉ có xe và liên kết được V06', async () => {
    const { nvvh, orderId, vehicleId, rom } = await deliveredOrder();
    const id = randomUUID();
    const file = await upload(nvvh, 'INCIDENT_PHOTO');
    const res = await report(nvvh, { vehicleId, id, type: 'VEHICLE_LOST', photoFileIds: [file] });
    expect(res.body).toMatchObject({ id, rentalOrderId: orderId, source: 'STAFF', vehicleId });
    expect((await report(nvvh, { id, vehicleId })).status).toBe(409);
    expect((await report(nvvh, { rentalOrderId: orderId, vehicleId: randomUUID() })).status).toBe(400);
    const kh = await bearer(t, 'kh1');
    expect((await api(kh).get('/incidents/' + id)).body.photoFileIds).toEqual([]);
    expect((await api(kh).get('/files/' + file)).status).toBe(403);
    const vehicle = '/vehicles/' + vehicleId;
    const version = (await api(rom).get(vehicle)).body.version as number;
    expect((await api(nvvh).post(vehicle + '/out-of-service', version, { incidentId: id, reason: 'Không tìm thấy xe' })).status).toBe(200);
    expect((await api(nvvh).get('/incidents')).body.meta.total).toBe(1);
  });

  it('khách báo được lúc quá hạn, sau khi trả chỉ NVVH ghi nhận theo mã đơn', async () => {
    const { orderId, q1 } = await deliveredOrder();
    const [order] = await ownerQuery<{ return_at: Date }>('SELECT return_at FROM rental_order WHERE id = $1', [orderId]);
    t.clock.advance(Math.ceil((order!.return_at.getTime() - t.clock.now().getTime()) / 60_000) + 180);
    expect(await t.app.get(ReturnService).markOverdue()).toBe(1);
    const kh = await bearer(t, 'kh1');
    const nvvh = await bearer(t, 'nvvh-q1');
    await openShift(await bearer(t, 'rom1'), q1, 'nvvh-q1');
    const data = { rentalOrderId: orderId };
    expect((await report(kh, data)).status).toBe(201);
    const path = '/rental-orders/' + orderId;
    const version = (await api(nvvh).get(path)).body.version as number;
    expect((await api(nvvh).post(path + '/return', version, { odo: 1200, energyLevel: 20 })).status).toBe(200);
    expect((await report(kh, data)).status).toBe(422);
    expect((await report(nvvh, data)).status).toBe(201);
  });

  it('từ chối sai vai trò, đơn chưa giao, vi phạm giao thông, sai chi nhánh và thiếu khóa', async () => {
    const { nvvh, orderId, vehicleId, rom } = await soonOrder();
    const kh = await bearer(t, 'kh1');
    expect((await report(kh, { vehicleId })).status).toBe(400);
    expect((await report(kh, { rentalOrderId: orderId })).body.errors[0].code).toBe('ORDER_NOT_ACTIVE');
    expect((await report(rom, { vehicleId })).status).toBe(403);
    expect((await report(await bearer(t, 'nvvh-q3'), { vehicleId })).status).toBe(403);
    expect((await report(nvvh, { vehicleId, type: 'TRAFFIC_VIOLATION' })).status).toBe(400);
    expect((await api(nvvh).post('/incidents', undefined, { vehicleId, type: 'OTHER', description: 'Hỏng lốp xe' })).status).toBe(400);
    expect((await api(nvvh).get('/incidents')).body.meta.total).toBe(0);
  });

  it('chỉ gắn ảnh đúng chủ, đúng loại, đã tải, không quá sáu và không dùng lại', async () => {
    const { nvvh, vehicleId } = await soonOrder();
    const send = (...photoFileIds: string[]) => report(nvvh, { vehicleId, photoFileIds });
    expect((await send(await upload(nvvh, 'INCIDENT_PHOTO', null))).status).toBe(422);
    expect((await send(await upload(nvvh, 'INCIDENT_PHOTO', Buffer.from('abc')))).status).toBe(422);
    expect((await send(await upload(nvvh, 'SIGNATURE'))).status).toBe(400);
    expect((await send(await upload(await bearer(t, 'kh1'), 'INCIDENT_PHOTO'))).status).toBe(400);
    const ids = await Promise.all(Array.from({ length: 6 }, () => upload(nvvh, 'INCIDENT_PHOTO')));
    expect((await send(...ids, randomUUID())).status).toBe(400);
    const results = await Promise.all([send(...ids), send(...ids)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await ownerQuery('SELECT count(*)::int AS n FROM incident_evidence')).toEqual([{ n: 6 }]);
    expect((await api(nvvh).get('/incidents')).body.meta.total).toBe(1);
  });

  it('không gắn ảnh đang bị dọn, kho lỗi thì lần quét sau thử lại', async () => {
    const { nvvh, vehicleId } = await soonOrder();
    const file = await upload(nvvh, 'INCIDENT_PHOTO');
    await ownerQuery("UPDATE stored_file SET created_at = now() - interval '25 hours' WHERE id = $1", [file]);
    const files = t.app.get(FilesService);
    const remove = vi.spyOn(t.app.get(Storage), 'remove').mockImplementationOnce(async () => {
      expect((await report(nvvh, { vehicleId, photoFileIds: [file] })).status).toBe(400);
      throw new Error('Kho tạm ngắt');
    });
    try {
      await expect(files.removeStale()).rejects.toThrow('Kho tạm ngắt');
      expect(await files.removeStale()).toBe(1);
      expect((await api(nvvh).get('/incidents')).body.meta.total).toBe(0);
    } finally {
      remove.mockRestore();
    }
  });

  it('hạn xác minh theo V tại thời điểm ghi, phân trang theo chi nhánh và đơn', async () => {
    const { nvvh, vehicleId } = await soonOrder();
    await rentalApi(() => t).setParameter('V', 9);
    const a = await report(nvvh, { vehicleId });
    expect(a.body.rentalOrderId).toBeNull();
    expect(Date.parse(a.body.verifyDeadlineAt) - Date.parse(a.body.createdAt)).toBe(9 * 3600_000);
    t.clock.advance(1);
    await rentalApi(() => t).setParameter('V', 10);
    const b = await report(nvvh, { vehicleId });
    expect(Date.parse(b.body.verifyDeadlineAt) - Date.parse(b.body.createdAt)).toBe(10 * 3600_000);
    expect((await api(nvvh).get('/incidents/' + (a.body.id as string))).body.verifyDeadlineAt).toBe(a.body.verifyDeadlineAt);
    const list = await api(nvvh).get('/incidents?page=2&pageSize=1');
    expect(list.body.meta).toEqual({ page: 2, pageSize: 1, total: 2 });
    expect(list.body.items).toHaveLength(1);
    expect((await api(nvvh).get('/incidents?rentalOrderId=' + randomUUID())).body.items).toEqual([]);
  });
});
