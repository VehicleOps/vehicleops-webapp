import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { handoverApi, inspectionApi } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { bodyFor, customerId, rentalApi } from './rental-fixtures';

let t: Started;
const { api, upload } = inspectionApi(() => t);
const { openShift, soonOrder, payDeposit, payRental, acceptContract, verifyRenter, recordedInspection, confirm, commands } = handoverApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });
afterAll(async () => { await t.app.close(); });

it('V02 chỉ cho lập biên bản và giải phóng xe theo đúng đơn đang giữ', async () => {
  const { orderId, vehicleId, vios, q1, nvvh } = await soonOrder();
  expect(await commands().prepareVehicles()).toBe(1);
  const later = await rentalApi(() => t).book(await bearer(t, 'kh2'), bodyFor(vios, q1));
  const start = (rentalOrderId: string) => api(nvvh).put(`/inspections/${randomUUID()}`, { rentalOrderId, type: 'PICKUP' });
  expect((await start(later)).status).toBe(409);
  expect((await api(nvvh).post(`/rental-orders/${later}/cancel`, 1, { reason: 'Hủy lượt thuê sau' })).status).toBe(200);
  expect(await ownerQuery('SELECT status FROM vehicle WHERE id = $1', [vehicleId])).toEqual([{ status: 'RESERVED' }]);
  expect((await start(orderId)).status).toBe(201);
});

async function recorded(nvvh: string, orderId: string) {
  expect(await commands().prepareVehicles()).toBe(1);
  const inspection = await recordedInspection(nvvh, orderId);
  expect((await api(nvvh).get(`/inspections/${inspection.id}`)).body.allowedActions).toEqual(['confirm', 'dispute', 'void']);
  return inspection;
}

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
    expect(blocked.body.errors.map((e: { code: string }) => e.code)).toEqual(['DEPOSIT_NOT_HELD', 'RENTAL_FEE_NOT_PAID', 'CONTRACT_NOT_ACCEPTED', 'RENTER_DOCUMENTS_INVALID']);
    expect(await states(orderId)).toEqual({ order: 'CONFIRMED', vehicle: 'RESERVED', inspection: 'RECORDED' });

    await payDeposit(rom, q1, nvvh, orderId);
    await acceptContract(nvvh, orderId);
    await verifyRenter(nvvh, orderId);
    // Cọc đã giữ nhưng chưa thu tiền thuê thì vẫn chưa giao được (D-42).
    expect((await confirm(nvvh, id, version, body)).body.errors.map((e: { code: string }) => e.code)).toEqual(['RENTAL_FEE_NOT_PAID']);
    await payRental(nvvh, orderId);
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
    expect((await api(kh).get(`/rental-orders/${orderId}`)).body).toMatchObject({ status: 'IN_PROGRESS', allowedActions: ['extend'], vehicle: { plate: '51A-000.01' } });
    expect((await ownerQuery(`SELECT payload->>'transition' AS t FROM audit_event WHERE entity_id IN ($1, $2) AND payload->>'transition' IN ('K04', 'R07')`, [id, orderId])).map((r) => r.t).sort()).toEqual(['K04', 'R07']);
  });
});

describe('thu tiền thuê tại quầy (D-42)', () => {
  it('đúng số phải thu, một lần, gửi lại cùng khóa không thu thêm; đơn đã thu thì không tự NO_SHOW', async () => {
    const { orderId, nvvh, rom, q1 } = await soonOrder();
    await payDeposit(rom, q1, nvvh, orderId);
    const due = (await api(nvvh).get(`/rental-orders/${orderId}`)).body.rentalFeeDue as number;
    const pay = (amount: number, key: string = randomUUID()) => t.http().post('/api/v1/payments/cash').set('Authorization', nvvh).set('Idempotency-Key', key).send({ rentalOrderId: orderId, purpose: 'RENTAL', amount });

    expect((await pay(due - 1)).body.errors).toEqual([{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
    const first = await pay(due, 'rent');
    expect(first.status).toBe(201);
    expect((await pay(due, 'rent')).body).toEqual(first.body);
    expect((await pay(due)).status).toBe(409);
    expect(await ownerQuery(`SELECT c.charge_type::text AS type, c.status, p.purpose::text AS purpose, p.amount::int AS amount, p.cash_float_id IS NOT NULL AS in_float FROM order_charge c JOIN payment p ON p.order_charge_id = c.id WHERE c.rental_order_id = $1`, [orderId]))
      .toEqual([{ type: 'OTHER', status: 'PAID', purpose: 'CHARGE_PAYMENT', amount: due, in_float: true }]);
    expect((await api(nvvh).get(`/rental-orders/${orderId}/deposit`)).body).toMatchObject({ rentalFeeDue: 0, deductions: [{ kind: 'RENTAL', status: 'PAID' }] });

    t.clock.advance(60 + 61);
    expect(await commands().expireNoShows()).toBe(0);
  });
});

describe('hủy đơn đã thu tiền thuê (D-45)', () => {
  async function rented() {
    const s = await soonOrder();
    await payDeposit(s.rom, s.q1, s.nvvh, s.orderId);
    await payRental(s.nvvh, s.orderId);
    const version = async (auth: string) => (await api(auth).get(`/rental-orders/${s.orderId}`)).body.version as number;
    const money = () => ownerQuery(`SELECT p.direction::text AS direction, p.amount::int AS amount, p.cash_float_id IS NOT NULL AS in_float, c.status FROM payment p JOIN order_charge c ON c.id = p.order_charge_id WHERE p.rental_order_id = $1 ORDER BY p.direction`, [s.orderId]);
    return { ...s, version, money };
  }

  it('khách phải hủy tại quầy; NVVH hủy thì hoàn đủ tiền thuê, cọc theo chính sách hủy', async () => {
    const { orderId, nvvh, version, money } = await rented();
    const kh = await bearer(t, 'kh1');
    expect((await api(kh).get(`/rental-orders/${orderId}`)).body.allowedActions).not.toContain('cancel');
    expect((await api(kh).post(`/rental-orders/${orderId}/cancel`, await version(kh))).body.errors).toEqual([{ code: 'RENTAL_FEE_PAID', target: 'rentalOrder' }]);
    const quote = (await api(nvvh).get(`/rental-orders/${orderId}/cancellation-quote`)).body;
    expect(quote).toMatchObject({ rentalRefund: expect.any(Number), forfeitAmount: 1000000 });
    expect((await api(nvvh).post(`/rental-orders/${orderId}/cancel`, await version(nvvh), { reason: 'Giấy tờ không đạt' })).status).toBe(200);
    expect(await money()).toEqual([
      { direction: 'IN', amount: quote.rentalRefund, in_float: true, status: 'REFUNDED' },
      { direction: 'OUT', amount: quote.rentalRefund, in_float: true, status: 'REFUNDED' },
    ]);
  });

  it('ROM hủy từ xa: không chi từ két người khác, để khoản chờ; NVVH chi khi khách tới quầy', async () => {
    const { orderId, nvvh, version, money, rom, q1 } = await rented();
    await openShift(rom, q1, 'nvvh-q1b');
    const other = await bearer(t, 'nvvh-q1b');
    const failed = await api(other).post(`/rental-orders/${orderId}/cancel`, await version(other), { reason: 'Khách đổi lịch' });
    expect(failed.body.errors).toEqual([{ code: 'INSUFFICIENT_CASH', target: 'cashFloat' }]);
    expect((await api(other).get(`/rental-orders/${orderId}`)).body.status).toBe('CONFIRMED');
    await ownerQuery(`UPDATE shift SET ended_at = now() - interval '1 minute'`);
    const done = await api(await bearer(t, 'rom1')).post(`/rental-orders/${orderId}/cancel`, await version(await bearer(t, 'rom1')), { cause: 'FACILITY', reason: 'Xe gặp sự cố' });
    expect(done.body).toMatchObject({ status: 'CANCELLED', deposit: { status: 'REFUNDED', deductedAmount: 0 } });
    const due = (await api(nvvh).get(`/rental-orders/${orderId}`)).body.pendingRentalRefund as number;
    expect(due).toBeGreaterThan(0);
    expect(await money()).toEqual([{ direction: 'IN', amount: due, in_float: true, status: 'REFUND_PENDING' }]);
    const payOut = (amount: number) => t.http().post('/api/v1/payments/cash').set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: orderId, purpose: 'RENTAL_REFUND', amount });
    expect((await payOut(due)).body.errors).toEqual([{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    await ownerQuery(`UPDATE shift SET ended_at = now() + interval '4 hours'`);
    const denied = await t.http().post('/api/v1/payments/cash').set('Authorization', other).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: orderId, purpose: 'RENTAL_REFUND', amount: due });
    expect(denied.status).toBe(422);
    expect(denied.body.errors).toEqual([{ code: 'INSUFFICIENT_CASH', target: 'cashFloat' }]);
    expect((await api(other).get(`/rental-orders/${orderId}/deposit`)).body.pendingRentalRefund).toBe(due);
    expect(await money()).toHaveLength(1);
    expect((await payOut(due - 1)).body.errors).toEqual([{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
    expect((await payOut(due)).body).toMatchObject({ purpose: 'RENTAL_REFUND', amount: due });
    expect(await money()).toEqual([
      { direction: 'IN', amount: due, in_float: true, status: 'REFUNDED' },
      { direction: 'OUT', amount: due, in_float: true, status: 'REFUNDED' },
    ]);
    expect((await api(nvvh).get(`/rental-orders/${orderId}/deposit`)).body.pendingRentalRefund).toBe(0);
    expect((await payOut(due)).status).toBe(409);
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

  it.each(['R05', 'R06'])('%s giải phóng lịch khi giấy tờ vừa hết hạn', async (transition) => {
    const { orderId, vehicleId, nvvh, rom, q1 } = await soonOrder();
    if (transition === 'R06') await payDeposit(rom, q1, nvvh, orderId);
    expect(await commands().prepareVehicles()).toBe(1);
    await ownerQuery(`UPDATE vehicle_document SET valid_until = current_date - 1 WHERE vehicle_id = $1 AND doc_type = 'LIABILITY_INSURANCE'`, [vehicleId]);
    if (transition === 'R06') {
      afterWait();
      expect(await commands().expireNoShows()).toBe(1);
    } else {
      const order = await api(nvvh).get(`/rental-orders/${orderId}`);
      expect((await api(nvvh).post(`/rental-orders/${orderId}/cancel`, order.body.version, { reason: 'Hủy trước giờ nhận' })).status).toBe(200);
    }
    expect(await ownerQuery(`SELECT v.status, h.is_active FROM vehicle v JOIN vehicle_schedule_hold h ON h.vehicle_id = v.id WHERE h.rental_order_id = $1`, [orderId]))
      .toEqual([{ status: 'OUT_OF_SERVICE', is_active: false }]);
    expect(await ownerQuery(`SELECT payload->'vehicleSwapOrderIds' AS orders FROM audit_event WHERE entity_id = $1 AND payload->>'transition' = 'V13'`, [vehicleId])).toEqual([{ orders: [] }]);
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
    await payDeposit(byInspection.rom, byInspection.q1, byInspection.nvvh, byInspection.orderId);
    await commands().prepareVehicles();
    expect((await api(byInspection.nvvh).put(`/inspections/${randomUUID()}`, { rentalOrderId: byInspection.orderId, type: 'PICKUP' })).status).toBe(201);
    afterWait();
    expect(await commands().expireNoShows()).toBe(0);
    expect(await ownerQuery('SELECT status FROM rental_order WHERE id = $1', [byInspection.orderId])).toEqual([{ status: 'CONFIRMED' }]);
  });

  it('D-41: ghi giấy tờ đồng thời với tác vụ không đến nhận chỉ cho một kết quả', async () => {
    const { orderId, rom, q1, nvvh: beforeWait } = await soonOrder();
    // Không để tác vụ hết hạn giữ chỗ hủy đơn trước khi hai lệnh tranh khóa.
    await payDeposit(rom, q1, beforeWait, orderId);
    afterWait();
    expect(await commands().expireHolds()).toBe(0);
    const nvvh = await bearer(t, 'nvvh-q1');
    const frontFileId = await upload(nvvh, 'IDENTITY_DOCUMENT');
    const customer = await customerId('kh1');
    const send = () => api(nvvh).post(`/customer-accounts/${customer}/identity-documents`, undefined, { type: 'CCCD', frontFileId, docNumber: '079204001234', rentalOrderId: orderId, identityMatch: true, dateOfBirth: '1996-05-01' });

    const [res, marked] = await Promise.all([send(), commands().expireNoShows()]);
    const [after] = await ownerQuery<{ status: string; documents: number }>('SELECT status, (SELECT count(*)::int FROM rental_order_document WHERE rental_order_id = ro.id) AS documents FROM rental_order ro WHERE id = $1', [orderId]);
    expect([res.status, marked, after]).toEqual(res.status === 201 ? [201, 0, { status: 'CONFIRMED', documents: 1 }] : [409, 1, { status: 'NO_SHOW', documents: 0 }]);
  });
});
