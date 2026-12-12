import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OrderCommandsService } from '../src/modules/rental/order-commands.service';
import { inspectionApi } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { at, bodyFor, customerId, rentalApi } from './rental-fixtures';

let t: Started;
const { setup, book } = rentalApi(() => t);
const { api, upload, fill } = inspectionApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });
afterAll(async () => { await t.app.close(); });

const commands = () => t.app.get(OrderCommandsService);
const vn = (offsetHours: number) => new Date(Date.now() + (7 + offsetHours) * 3600_000).toISOString();

async function soonOrder() {
  const s = await setup();
  const vehicleId = await s.car(s.vios, s.q1);
  const orderId = await book(await bearer(t, 'kh1'), bodyFor(s.vios, s.q1, { pickupAt: new Date(Date.now() + 3600_000).toISOString(), returnAt: at(2) }));
  return { ...s, orderId, vehicleId, nvvh: await bearer(t, 'nvvh-q1') };
}

async function payDeposit(rom: string, branchId: string, nvvh: string, orderId: string) {
  const start = vn(-1);
  await api(rom).post('/shifts', undefined, { branchId, date: start.slice(0, 10), startTime: start.slice(11, 16), endTime: vn(7).slice(11, 16), staffIds: [await customerId('nvvh-q1')] });
  const paid = await t.http().post('/api/v1/payments/cash').set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: orderId, purpose: 'DEPOSIT', amount: 5000000 });
  expect(paid.status).toBe(201);
}

async function acceptContract(nvvh: string, orderId: string) {
  const version = (await api(nvvh).get(`/rental-orders/${orderId}`)).body.version as number;
  expect((await api(nvvh).post(`/rental-orders/${orderId}/contract/accept`, version)).status).toBe(200);
}

async function verifyRenter(nvvh: string, orderId: string) {
  const customer = await customerId('kh1');
  for (const type of ['CCCD', 'GPLX']) {
    const res = await api(nvvh).post(`/customer-accounts/${customer}/identity-documents`, undefined, {
      type, frontFileId: await upload(nvvh, 'IDENTITY_DOCUMENT'), docNumber: '079204001234', rentalOrderId: orderId, identityMatch: true, dateOfBirth: '1996-05-01',
      ...(type === 'GPLX' && { licenseClass: 'B', expiresAt: '2099-01-01T16:59:59Z' }),
    });
    expect(res.status).toBe(201);
  }
}

async function recorded(nvvh: string, orderId: string) {
  expect(await commands().prepareVehicles()).toBe(1);
  const id = randomUUID();
  await api(nvvh).put(`/inspections/${id}`, { rentalOrderId: orderId, type: 'PICKUP' });
  const { version } = await fill(nvvh, id);
  const res = await api(nvvh).post(`/inspections/${id}/submit`, version);
  expect(res.body).toMatchObject({ status: 'RECORDED', allowedActions: ['confirm', 'dispute', 'void'] });
  return { id, version: res.body.version as number };
}

const confirm = (auth: string, id: string, version: number, body: object, key: string = randomUUID()) =>
  t.http().post(`/api/v1/inspections/${id}/confirm`).set('Authorization', auth).set('If-Match', `"v${version}"`).set('Idempotency-Key', key).send(body);

const states = async (orderId: string) =>
  (await ownerQuery<{ order: string; vehicle: string; inspection: string }>(
    `SELECT ro.status AS "order", v.status AS vehicle, (SELECT status FROM inspection WHERE rental_order_id = ro.id) AS inspection
       FROM rental_order ro JOIN vehicle v ON v.id = ro.vehicle_id WHERE ro.id = $1`, [orderId]))[0];

describe('bàn giao xe (K04, V04, R07)', () => {
  it('thiếu cọc, hợp đồng, giấy tờ thì 422 và không đổi gì; đủ thì khách ký, xe và đơn chuyển cùng lúc', async () => {
    const { orderId, nvvh, rom, q1 } = await soonOrder();
    const { id, version } = await recorded(nvvh, orderId);
    const signature = await upload(nvvh, 'SIGNATURE');
    const body = { customerAcknowledged: true, customerSignatureFileId: signature };

    const blocked = await confirm(nvvh, id, version, body);
    expect(blocked.status).toBe(422);
    expect(blocked.body.errors.map((e: { code: string }) => e.code)).toEqual(['DEPOSIT_NOT_HELD', 'CONTRACT_NOT_ACCEPTED', 'RENTER_DOCUMENTS_INVALID']);
    expect(await states(orderId)).toEqual({ order: 'CONFIRMED', vehicle: 'RESERVED', inspection: 'RECORDED' });

    await payDeposit(rom, q1, nvvh, orderId);
    await acceptContract(nvvh, orderId);
    await verifyRenter(nvvh, orderId);
    expect((await api(nvvh).get(`/rental-orders/${orderId}/handover-readiness`)).body.ready).toBe(true);
    expect((await confirm(nvvh, id, version, { customerAcknowledged: false, customerSignatureFileId: signature })).status).toBe(400);
    expect((await confirm(nvvh, id, version, { ...body, customerSignatureFileId: await upload(nvvh, 'SIGNATURE', null) })).body.errors[0].code).toBe('FILE_NOT_UPLOADED');
    expect((await confirm(nvvh, id, version, { ...body, customerSignatureFileId: await upload(nvvh, 'INSPECTION_PHOTO') })).body.errors).toEqual([{ field: 'customerSignatureFileId', code: 'UNKNOWN_FILE' }]);
    expect((await confirm(await bearer(t, 'nvvh-q3'), id, version, body)).status).toBe(403);
    expect((await confirm(nvvh, id, version - 1, body)).status).toBe(412);

    const done = await confirm(nvvh, id, version, body, 'once');
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ inspection: { id, status: 'CONFIRMED' }, vehicle: { status: 'IN_USE' }, rentalOrder: { id: orderId, status: 'IN_PROGRESS' } });
    expect((await confirm(nvvh, id, version, body, 'once')).body).toEqual(done.body);
    expect((await confirm(nvvh, id, version + 1, body)).status).toBe(409);

    expect((await api(nvvh).get(`/inspections/${id}`)).body).toMatchObject({ customerSignatureFileId: signature, allowedActions: [] });
    const kh = await bearer(t, 'kh1');
    expect((await api(kh).get(`/files/${signature}`)).status).toBe(200);
    expect((await api(kh).get(`/rental-orders/${orderId}`)).body).toMatchObject({ status: 'IN_PROGRESS', allowedActions: [], vehicle: { plate: '51A-000.01' } });
    expect((await ownerQuery(`SELECT payload->>'transition' AS t FROM audit_event WHERE entity_id IN ($1, $2) AND payload->>'transition' IN ('K04', 'R07')`, [id, orderId])).map((r) => r.t).sort()).toEqual(['K04', 'R07']);
  });
});

describe('khách không đến nhận (R06)', () => {
  const afterWait = () => t.clock.advance(60 + 61);

  it('quá giờ nhận cộng W: đơn NO_SHOW, cọc D04, hủy biên bản đang mở, trả xe', async () => {
    const { orderId, vehicleId, nvvh, rom, q1 } = await soonOrder();
    await payDeposit(rom, q1, nvvh, orderId);
    await commands().prepareVehicles();
    t.clock.advance(60 + 59);
    expect(await commands().expireNoShows()).toBe(0);
    t.clock.advance(2);
    expect(await commands().expireNoShows()).toBe(1);
    expect(await commands().expireNoShows()).toBe(0);
    expect(await ownerQuery('SELECT ro.status, d.status AS deposit, d.deducted_amount::int AS deducted, v.status AS vehicle, h.is_active FROM rental_order ro JOIN deposit d ON d.rental_order_id = ro.id JOIN vehicle v ON v.id = $2 JOIN vehicle_schedule_hold h ON h.rental_order_id = ro.id WHERE ro.id = $1', [orderId, vehicleId]))
      .toEqual([{ status: 'NO_SHOW', deposit: 'FORFEITED', deducted: 1000000, vehicle: 'AVAILABLE', is_active: false }]);
  });

  it('chưa cọc thì D11', async () => {
    const first = await soonOrder();
    // Đơn đặt trực tuyến chưa cọc bị hủy theo hạn giữ chỗ trước; đơn tại quầy không có hạn đó.
    await ownerQuery('UPDATE rental_order SET hold_expires_at = NULL WHERE id = $1', [first.orderId]);
    afterWait();
    expect(await commands().expireNoShows()).toBe(1);
    expect(await ownerQuery('SELECT ro.status, d.status AS deposit FROM rental_order ro JOIN deposit d ON d.rental_order_id = ro.id WHERE ro.id = $1', [first.orderId])).toEqual([{ status: 'NO_SHOW', deposit: 'CANCELLED' }]);

  });

  it('D-41: đã ghi giấy tờ, hoặc chỉ mới mở biên bản bàn giao, thì không tự chuyển và cọc giữ nguyên', async () => {
    const byDocuments = await soonOrder();
    await payDeposit(byDocuments.rom, byDocuments.q1, byDocuments.nvvh, byDocuments.orderId);
    await verifyRenter(byDocuments.nvvh, byDocuments.orderId);
    afterWait();
    expect(await commands().expireNoShows()).toBe(0);
    expect(await ownerQuery('SELECT ro.status, d.status AS deposit FROM rental_order ro JOIN deposit d ON d.rental_order_id = ro.id WHERE ro.id = $1', [byDocuments.orderId]))
      .toEqual([{ status: 'CONFIRMED', deposit: 'HELD' }]);

    t.clock.reset();
    await resetData(t);
    const byInspection = await soonOrder();
    await commands().prepareVehicles();
    await api(byInspection.nvvh).put(`/inspections/${randomUUID()}`, { rentalOrderId: byInspection.orderId, type: 'PICKUP' });
    afterWait();
    expect(await commands().expireNoShows()).toBe(0);
  });

  it('D-41: ghi giấy tờ đồng thời với tác vụ không đến nhận chỉ cho một kết quả', async () => {
    const { orderId } = await soonOrder();
    afterWait();
    const nvvh = await bearer(t, 'nvvh-q1');
    const frontFileId = await upload(nvvh, 'IDENTITY_DOCUMENT');
    const customer = await customerId('kh1');
    const send = () => api(nvvh).post(`/customer-accounts/${customer}/identity-documents`, undefined, { type: 'CCCD', frontFileId, docNumber: '079204001234', rentalOrderId: orderId, identityMatch: true, dateOfBirth: '1996-05-01' });

    const [res, marked] = await Promise.all([send(), commands().expireNoShows()]);
    const [after] = await ownerQuery<{ status: string; documents: number }>('SELECT status, (SELECT count(*)::int FROM rental_order_document WHERE rental_order_id = ro.id) AS documents FROM rental_order ro WHERE id = $1', [orderId]);
    expect([res.status, marked, after]).toEqual(res.status === 201 ? [201, 0, { status: 'CONFIRMED', documents: 1 }] : [409, 1, { status: 'NO_SHOW', documents: 0 }]);
  });
});
