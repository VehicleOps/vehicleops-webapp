import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OrderCommandsService } from '../src/modules/rental/order-commands.service';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { at, bodyFor, customerId, rentalApi } from './rental-fixtures';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });

const { setup, submit, result, book, setParameter, settledRental } = rentalApi(() => t);

const get = (auth: string, path: string) => t.http().get(`/api/v1${path}`).set('Authorization', auth);
const command = (auth: string, id: string, name: string, ifMatch: string, body: object = {}) =>
  t.http().post(`/api/v1/rental-orders/${id}/${name}`).set('Authorization', auth).set('If-Match', ifMatch).send(body);
const activeHolds = () => ownerQuery(`SELECT 1 FROM vehicle_schedule_hold WHERE is_active`);

describe('danh sách, chi tiết đơn', () => {
  it('khách chỉ thấy đơn của mình, không thấy xe, số điện thoại, điểm rủi ro; nhân viên theo chi nhánh', async () => {
    const { q1, q3, vios, car } = await setup();
    const vehicle = await car(vios, q1);
    await car(vios, q3);
    const kh1 = await bearer(t, 'kh1');
    const kh2 = await bearer(t, 'kh2');
    const first = await book(kh1, bodyFor(vios, q1));
    await book(kh2, bodyFor(vios, q3));

    const mine = (await get(kh1, '/rental-orders')).body;
    expect(mine.meta).toEqual({ total: 1, page: 1, pageSize: 20 });
    expect(mine.items[0]).toMatchObject({ id: first, status: 'CONFIRMED', vehicle: null, vehicleId: null, allowedActions: ['cancel'], contractAccepted: false, priceSnapshot: { days: 2, rentalAmount: 1600000, depositAmount: 5000000, oneWayFee: 0 }, deposit: { status: 'PENDING', amount: 5000000 } });
    expect(mine.items[0]).not.toHaveProperty('customerName');
    const detail = await get(kh1, `/rental-orders/${first}`);
    expect(detail.headers.etag).toBe('"v1"');
    expect(detail.body).not.toHaveProperty('customerRisk');
    expect(detail.body).not.toHaveProperty('customerPhone');
    expect((await get(kh2, `/rental-orders/${first}`)).status).toBe(403);

    const nvvh = await bearer(t, 'nvvh-q1');
    const staff = (await get(nvvh, `/rental-orders/${first}`)).body;
    expect(staff).toMatchObject({ vehicleId: vehicle, vehicle: { modelName: 'Toyota Vios' }, customerRisk: null, allowedActions: ['cancel'] });
    expect(staff.customerName).toBeTruthy();
    expect(staff.customerPhone).toBeTruthy();
    expect((await get(nvvh, '/rental-orders')).body.meta.total).toBe(1);
    expect((await get(await bearer(t, 'gd1'), '/rental-orders')).body.meta.total).toBe(2);
    expect((await get(await bearer(t, 'it1'), '/rental-orders')).status).toBe(403);
    const rom = await bearer(t, 'rom1');
    expect((await get(rom, '/rental-orders?status=CANCELLED')).body.meta.total).toBe(0);
    expect((await get(rom, `/rental-orders?q=${staff.vehicle.plate}`)).body.items.map((o: { id: string }) => o.id)).toEqual([first]);
    expect((await get(rom, `/rental-orders?branchId=${q3}&from=${at(3).slice(0, 10)}&to=${at(4).slice(0, 10)}`)).body.meta.total).toBe(1);
    expect((await get(rom, '/rental-orders?sort=price&from=x')).body.errors).toEqual([{ field: 'from', code: 'INVALID_DATE' }, { field: 'sort', code: 'INVALID_VALUE' }]);
  });
});

describe('duyệt và từ chối', () => {
  async function pendingOrder() {
    const s = await setup();
    const history = await s.car(s.altis, s.q1);
    await settledRental(history, 'kh1');
    await setParameter('THETA', 10);
    const kh = await bearer(t, 'kh1');
    const rom = await bearer(t, 'rom1');
    const vehicle = await s.car(s.vios, s.q1);
    const id = await book(kh, bodyFor(s.vios, s.q1));
    return { ...s, kh, rom, vehicle, id };
  }

  it('R03: ROM duyệt thì giữ xe, chốt giá, tạo cọc; duyệt lại 409; ETag cũ 412', async () => {
    const { kh, rom, vehicle, id } = await pendingOrder();
    const before = (await get(rom, `/rental-orders/${id}`)).body;
    expect(before).toMatchObject({ status: 'PENDING_APPROVAL', priceSnapshot: null, deposit: null, allowedActions: ['approve', 'reject'], customerRisk: { score: 15, threshold: 10 } });
    expect((await command(await bearer(t, 'nvvh-q1'), id, 'approve', '"v1"')).status).toBe(403);
    expect((await command(rom, id, 'approve', '"v9"')).status).toBe(412);
    const accepted = await command(rom, id, 'approve', '"v1"');
    expect(accepted.status).toBe(202);
    expect(await result(rom, accepted.body.requestId)).toMatchObject({ status: 'SUCCEEDED', rentalOrderId: id, orderStatus: 'CONFIRMED' });
    const after = (await get(rom, `/rental-orders/${id}`)).body;
    expect(after).toMatchObject({ status: 'CONFIRMED', version: 2, vehicleId: vehicle, priceSnapshot: { rentalAmount: 1600000 }, deposit: { status: 'PENDING' } });
    expect(after.holdExpiresAt).toBeTruthy();
    expect(await activeHolds()).toHaveLength(1);
    expect((await command(rom, id, 'approve', '"v2"')).status).toBe(409);
    expect((await get(kh, `/rental-orders/${id}`)).body.status).toBe('CONFIRMED');
  });

  it('T-05: xe vừa bị giữ thì yêu cầu duyệt bị từ chối, đơn vẫn chờ duyệt', async () => {
    const { rom, q1, vios, id } = await pendingOrder();
    await book(await bearer(t, 'kh2'), bodyFor(vios, q1));
    const accepted = await command(rom, id, 'approve', '"v1"');
    expect(await result(rom, accepted.body.requestId)).toMatchObject({ status: 'REJECTED', reason: 'NO_VEHICLE_AVAILABLE', rentalOrderId: id, orderStatus: 'PENDING_APPROVAL' });
    expect(await activeHolds()).toHaveLength(1);
  });

  it('R04: từ chối cần lý do; khách không thấy lý do ROM ghi', async () => {
    const { kh, rom, id } = await pendingOrder();
    expect((await command(rom, id, 'reject', '"v1"')).status).toBe(400);
    const res = await command(rom, id, 'reject', '"v1"', { reason: 'Rủi ro cao theo lịch sử' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'REJECTED', cancelReason: 'Rủi ro cao theo lịch sử', allowedActions: [] });
    expect((await get(kh, `/rental-orders/${id}`)).body.cancelReason).toBeNull();
    expect((await command(rom, id, 'reject', '"v2"', { reason: 'lần nữa' })).status).toBe(409);
  });
});

describe('hủy đơn và hết hạn giữ chỗ', () => {
  async function confirmed(who = 'kh1') {
    const s = await setup();
    await s.car(s.vios, s.q1);
    const auth = await bearer(t, who);
    const id = await book(auth, bodyFor(s.vios, s.q1, who === 'kh1' ? {} : { customerId: await customerId('kh1') }));
    return { ...s, auth, id };
  }

  it('R05: khách hủy thì hủy cọc chờ, nhả lịch; đặt lại được', async () => {
    const { auth, q1, vios, id } = await confirmed();
    expect((await get(auth, `/rental-orders/${id}/cancellation-quote`)).body).toEqual({ rentalOrderId: id, cancellable: true, depositPaid: 0, forfeitAmount: 0, refundAmount: 0, policy: { H: 24, forfeitRate: 20 } });
    expect((await command(await bearer(t, 'kh2'), id, 'cancel', '"v1"')).status).toBe(403);
    expect((await t.http().post(`/api/v1/rental-orders/${id}/cancel`).set('Authorization', auth)).status).toBe(428);
    const res = await command(auth, id, 'cancel', '"v1"', { reason: 'Đổi kế hoạch' });
    expect(res.body).toMatchObject({ status: 'CANCELLED', version: 2, cancelReason: 'Đổi kế hoạch', deposit: { status: 'CANCELLED' }, holdExpiresAt: null, allowedActions: [] });
    expect(res.headers.etag).toBe('"v2"');
    expect(await activeHolds()).toHaveLength(0);
    expect((await command(auth, id, 'cancel', '"v2"')).status).toBe(409);
    await book(auth, bodyFor(vios, q1));
  });

  it('T-20: đổi H sau khi chốt không ảnh hưởng đơn cũ; qua giờ nhận thì khách không hủy được, nhân viên vẫn hủy được', async () => {
    const { auth, id } = await confirmed();
    await setParameter('H', 48);
    expect((await get(auth, `/rental-orders/${id}/cancellation-quote`)).body.policy.H).toBe(24);
    t.clock.advance(5 * 24 * 60);
    const late = await bearer(t, 'kh1');
    expect((await get(late, `/rental-orders/${id}`)).body.allowedActions).toEqual([]);
    expect((await command(late, id, 'cancel', '"v1"')).body.errors).toEqual([{ code: 'PICKUP_TIME_PASSED', target: 'pickupAt' }]);
    expect((await command(await bearer(t, 'nvvh-q1'), id, 'cancel', '"v1"', { reason: 'Giấy tờ không đạt' })).status).toBe(200);
  });

  it('đơn đã giữ cọc chưa hủy được ở đây, không đổi gì', async () => {
    const { auth, id } = await confirmed();
    await ownerQuery(`INSERT INTO payment (rental_order_id, deposit_id, purpose, direction, method, amount, status, gateway_txn_ref) SELECT rental_order_id, id, 'DEPOSIT', 'IN', 'VNPAY', required_amount, 'SUCCESS', 'T-1' FROM deposit WHERE rental_order_id = $1`, [id]);
    await ownerQuery(`UPDATE deposit SET status = 'HELD', held_amount = required_amount WHERE rental_order_id = $1`, [id]);
    const res = await command(auth, id, 'cancel', '"v1"');
    expect(res.body.errors).toEqual([{ code: 'DEPOSIT_HELD', target: 'deposit' }]);
    expect(await activeHolds()).toHaveLength(1);
  });

  it('BR-S36: đơn web hết P phút chưa cọc bị hủy bởi Hệ thống; đơn tại quầy thì không', async () => {
    const web = await confirmed();
    const commands = t.app.get(OrderCommandsService);
    expect(await commands.expireHolds()).toBe(0);
    t.clock.advance(16);
    expect(await commands.expireHolds()).toBe(1);
    expect((await get(await bearer(t, 'rom1'), `/rental-orders/${web.id}`)).body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Hết thời hạn giữ chỗ chờ đặt cọc', deposit: { status: 'CANCELLED' } });
    expect(await activeHolds()).toHaveLength(0);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE action = 'CANCEL' AND entity_id = $1 AND actor_account_id IS NULL`, [web.id])).toHaveLength(1);

    const staff = await bearer(t, 'nvvh-q1');
    const counter = await submit(staff, bodyFor(web.vios, web.q1, { customerId: await customerId('kh1') }));
    await result(staff, counter.body.requestId);
    t.clock.advance(60);
    expect(await commands.expireHolds()).toBe(0);
  });
});

describe('GET /customers/{id}/rental-history', () => {
  it('NVVH, ROM xem tóm tắt và điểm rủi ro; khách, Giám đốc không xem được', async () => {
    const { q1, vios, car } = await setup();
    await settledRental(await car(vios, q1), 'kh1');
    const kh = await bearer(t, 'kh1');
    const id = await book(kh, bodyFor(vios, q1));
    const path = `/customers/${await customerId('kh1')}/rental-history`;
    const res = await get(await bearer(t, 'nvvh-q1'), path);
    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({ totalOrders: 2, completedOrders: 1, lateReturns: 0, cancelledOrders: 0, incidents: 0, outstandingDebt: 0 });
    expect(res.body.riskAssessment).toEqual({ score: 15, threshold: 30, requiresApproval: false, source: 'BONUS_MALUS' });
    expect(res.body.items[0]).toMatchObject({ rentalOrderId: id, rentalAmount: 1600000 });
    expect((await get(await bearer(t, 'nvvh-q3'), path)).body.items).toEqual([]);
    expect((await get(kh, path)).status).toBe(403);
    expect((await get(await bearer(t, 'gd1'), path)).status).toBe(403);
  });
});
