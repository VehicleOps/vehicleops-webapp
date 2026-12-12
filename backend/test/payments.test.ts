import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { bodyFor, customerId, rentalApi } from './rental-fixtures';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });

const { setup, submit, result, book, setParameter } = rentalApi(() => t);

const vn = (offsetHours: number) => new Date(Date.now() + (7 + offsetHours) * 3600_000).toISOString();
let key = 0;
const pay = (auth: string, orderId: string, amount = 5000000) =>
  t.http().post('/api/v1/payments/cash').set('Authorization', auth).set('Idempotency-Key', `p-${++key}`).send({ rentalOrderId: orderId, purpose: 'DEPOSIT', amount });
const get = (auth: string, path: string) => t.http().get(`/api/v1${path}`).set('Authorization', auth);
const cancel = (auth: string, id: string, version: number, body: object = {}) => t.http().post(`/api/v1/rental-orders/${id}/cancel`).set('Authorization', auth).set('If-Match', `"v${version}"`).send(body);

// Ca đang diễn ra: bắt đầu một giờ trước, dài tám giờ.
async function openShift(rom: string, branchId: string, staff = 'nvvh-q1') {
  const start = vn(-1);
  return t.http().post('/api/v1/shifts').set('Authorization', rom)
    .send({ branchId, date: start.slice(0, 10), startTime: start.slice(11, 16), endTime: vn(7).slice(11, 16), staffIds: [await customerId(staff)] });
}

async function confirmedOrder() {
  const s = await setup();
  await s.car(s.vios, s.q1);
  const kh = await bearer(t, 'kh1');
  const id = await book(kh, bodyFor(s.vios, s.q1));
  return { ...s, kh, id, nvvh: await bearer(t, 'nvvh-q1') };
}

describe('ca làm việc tối thiểu', () => {
  it('ROM xếp ca cho NVVH của chi nhánh; trùng ca hoặc sai chi nhánh bị từ chối', async () => {
    const { rom, q1, q3 } = await setup();
    const created = await openShift(rom, q1);
    expect(created.status).toBe(201);
    expect(created.body.staffIds).toHaveLength(1);
    expect((await openShift(rom, q1)).body.errors).toEqual([{ code: 'ASSIGNEE_NOT_ELIGIBLE', target: await customerId('nvvh-q1') }]);
    expect((await openShift(rom, q3)).status).toBe(422);
    expect((await openShift(await bearer(t, 'nvvh-q1'), q1)).status).toBe(403);
    expect((await get(await bearer(t, 'nvvh-q1'), '/shifts')).body.meta.total).toBe(1);
    expect((await get(await bearer(t, 'nvvh-q3'), '/shifts')).body.meta.total).toBe(0);
  });
});

describe('thu cọc tiền mặt (D02)', () => {
  it('cần ca đang mở và đúng số tiền; thu xong cọc HELD, hết hạn giữ chỗ; gửi lại không thu hai lần', async () => {
    const { rom, q1, kh, id, nvvh } = await confirmedOrder();
    expect((await pay(nvvh, id)).body.errors).toEqual([{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    await openShift(rom, q1);
    expect((await pay(nvvh, id, 100)).body.errors).toEqual([{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
    expect((await pay(kh, id)).status).toBe(403);
    const send = () => t.http().post('/api/v1/payments/cash').set('Authorization', nvvh).set('Idempotency-Key', 'once').send({ rentalOrderId: id, purpose: 'DEPOSIT', amount: 5000000 });
    const paid = await send();
    expect(paid.status).toBe(201);
    expect(paid.body).toMatchObject({ depositStatus: 'HELD', method: 'CASH', amount: 5000000 });
    expect((await send()).body.paymentId).toBe(paid.body.paymentId);
    expect((await pay(nvvh, id)).status).toBe(409);
    const deposit = (await get(kh, `/rental-orders/${id}/deposit`)).body;
    expect(deposit).toMatchObject({ status: 'HELD', amount: 5000000, heldAmount: 5000000 });
    expect(deposit.payments).toHaveLength(1);
    expect((await get(kh, `/rental-orders/${id}`)).body).toMatchObject({ holdExpiresAt: null, allowedActions: ['contract/accept', 'cancel'], pendingCashRefund: 0 });
    expect((await get(await bearer(t, 'kh2'), `/rental-orders/${id}/deposit`)).status).toBe(403);
  });
});

describe('hủy đơn đã cọc (D03, D04) và chi hoàn tại quầy (ERD-27)', () => {
  async function held() {
    const s = await confirmedOrder();
    await openShift(s.rom, s.q1);
    expect((await pay(s.nvvh, s.id)).status).toBe(201);
    const version = (await get(s.nvvh, `/rental-orders/${s.id}`)).body.version as number;
    return { ...s, version };
  }
  const refund = (auth: string, orderId: string, amount: number) =>
    t.http().post('/api/v1/payments/cash').set('Authorization', auth).set('Idempotency-Key', `r-${++key}`).send({ rentalOrderId: orderId, purpose: 'DEPOSIT_REFUND', amount });
  const outgoing = () => ownerQuery(`SELECT amount::int AS amount FROM payment WHERE direction = 'OUT'`);

  it('khách hủy trực tuyến: không tạo dòng chi, có khoản chờ hoàn và thông báo; NVVH chi thì về 0', async () => {
    const { kh, id, nvvh, version } = await held();
    const res = await cancel(kh, id, version);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'CANCELLED', pendingCashRefund: 5000000, deposit: { status: 'REFUNDED', refundAmount: 0, deductedAmount: 0 } });
    expect(await outgoing()).toHaveLength(0);
    const [note] = await ownerQuery<{ content: string }>(`SELECT content FROM notification WHERE notif_type = 'CASH_REFUND_DUE' AND ref_id = $1`, [id]);
    expect(note!.content).toContain('5.000.000');
    expect((await get(nvvh, '/refunds')).body.items).toEqual([expect.objectContaining({ rentalOrderId: id, amount: 5000000, status: 'PENDING', completedAt: null })]);
    expect((await get(await bearer(t, 'nvvh-q3'), '/refunds')).body.items).toEqual([]);

    expect((await refund(nvvh, id, 5000001)).body.errors).toEqual([{ code: 'AMOUNT_MISMATCH', target: 'amount' }]);
    expect((await refund(kh, id, 5000000)).status).toBe(403);
    expect((await refund(nvvh, id, 5000000)).status).toBe(201);
    expect((await refund(nvvh, id, 1)).status).toBe(409);
    expect((await get(kh, `/rental-orders/${id}/deposit`)).body).toMatchObject({ pendingCashRefund: 0, refundAmount: 5000000 });
    expect((await get(nvvh, '/refunds')).body.items).toEqual([expect.objectContaining({ status: 'SUCCEEDED', amount: 5000000 })]);
    expect(await outgoing()).toEqual([{ amount: 5000000 }]);
  });

  it('D-37: ROM hủy sau mốc H theo yêu cầu khách: giữ phần cọc theo mức đã chốt, phần còn lại chờ hoàn, chi được nhiều lần', async () => {
    const { id, version } = await held();
    await setParameter('FORFEIT_RATE', 50);
    t.clock.advance(3 * 24 * 60);
    // Sau khi tua đồng hồ: đăng nhập lại, mở ca mới.
    const rom = await bearer(t, 'rom1');
    const q1 = (await ownerQuery<{ id: string }>(`SELECT id FROM branch WHERE name = 'Chi nhánh Quận 1'`))[0]!.id;
    const res = await cancel(rom, id, version, { cause: 'CUSTOMER_REQUEST', reason: 'Khách gọi nhờ hủy' });
    // Mức mất cọc chốt lúc đặt là 20%, không theo 50% đổi sau đó.
    expect(res.body).toMatchObject({ pendingCashRefund: 4000000, deposit: { status: 'FORFEITED', deductedAmount: 1000000 } });
    const nvvh = await bearer(t, 'nvvh-q1');
    expect((await refund(nvvh, id, 4000000)).body.errors).toEqual([{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    const now = new Date(t.clock.now().getTime() + 6 * 3600_000).toISOString();
    const end = new Date(t.clock.now().getTime() + 8 * 3600_000).toISOString();
    await t.http().post('/api/v1/shifts').set('Authorization', rom).send({ branchId: q1, date: now.slice(0, 10), startTime: now.slice(11, 16), endTime: end.slice(11, 16), staffIds: [await customerId('nvvh-q1')] });
    expect((await refund(nvvh, id, 1000000)).status).toBe(201);
    expect((await get(nvvh, `/rental-orders/${id}`)).body.pendingCashRefund).toBe(3000000);
    expect((await refund(nvvh, id, 3000000)).status).toBe(201);
    expect((await get(nvvh, `/rental-orders/${id}`)).body.pendingCashRefund).toBe(0);
  });

  it('D-37: ROM hủy sau mốc H do cơ sở: hoàn đủ; ROM bắt buộc chọn nguyên nhân, người khác không chọn được', async () => {
    const { id, version } = await held();
    t.clock.advance(3 * 24 * 60);
    const rom = await bearer(t, 'rom1');
    expect((await cancel(rom, id, version)).body.errors).toEqual([{ field: 'cause', code: 'REQUIRED' }, { field: 'reason', code: 'REQUIRED' }]);
    expect((await cancel(await bearer(t, 'nvvh-q1'), id, version, { cause: 'FACILITY' })).body.errors).toEqual([{ field: 'cause', code: 'NOT_ALLOWED_FOR_ROLE' }]);
    const quote = async (query: string) => (await get(rom, `/rental-orders/${id}/cancellation-quote${query}`)).body;
    expect(await quote('')).toMatchObject({ forfeitAmount: 1000000, refundAmount: 4000000 });
    expect(await quote('?cause=FACILITY')).toMatchObject({ forfeitAmount: 0, refundAmount: 5000000 });
    const res = await cancel(rom, id, version, { cause: 'FACILITY', reason: 'Xe hỏng, không còn xe thay' });
    expect(res.body).toMatchObject({ pendingCashRefund: 5000000, deposit: { status: 'REFUNDED', deductedAmount: 0 } });
    expect(await ownerQuery(`SELECT payload->>'cause' AS cause FROM audit_event WHERE action = 'CANCEL' AND entity_id = $1`, [id])).toEqual([{ cause: 'FACILITY' }]);
  });

  it('đơn tại quầy NVVH đặt hộ: thu, hủy, chi lại trong cùng ca, một két', async () => {
    const { q1, vios, car, rom } = await setup();
    await car(vios, q1);
    await openShift(rom, q1);
    const nvvh = await bearer(t, 'nvvh-q1');
    const done = await result(nvvh, (await submit(nvvh, bodyFor(vios, q1, { customerId: await customerId('kh1') }))).body.requestId);
    await pay(nvvh, done.rentalOrderId);
    const version = (await get(nvvh, `/rental-orders/${done.rentalOrderId as string}`)).body.version as number;
    await cancel(nvvh, done.rentalOrderId, version);
    await refund(nvvh, done.rentalOrderId, 5000000);
    expect(await ownerQuery(`SELECT direction::text AS direction, amount::int AS amount FROM payment ORDER BY created_at`)).toEqual([{ direction: 'IN', amount: 5000000 }, { direction: 'OUT', amount: 5000000 }]);
    expect(await ownerQuery(`SELECT 1 FROM cash_float`)).toHaveLength(1);
  });
});
