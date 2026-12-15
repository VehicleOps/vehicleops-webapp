import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { handoverApi, inspectionApi } from './handover-fixtures';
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
async function schedule(rom: string, branchId: string, staff = 'nvvh-q1') {
  const start = vn(-1);
  return t.http().post('/api/v1/shifts').set('Authorization', rom)
    .send({ branchId, date: start.slice(0, 10), startTime: start.slice(11, 16), endTime: vn(7).slice(11, 16), staffIds: [await customerId(staff)] });
}

const { openShift } = handoverApi(() => t);
const { api } = inspectionApi(() => t);
const open = (auth: string, id: string, body: object, requestKey = `open-${++key}`) =>
  t.http().post(`/api/v1/shifts/${id}/open`).set('Authorization', auth).set('Idempotency-Key', requestKey).send(body);

async function confirmedOrder() {
  const s = await setup();
  await s.car(s.vios, s.q1);
  const kh = await bearer(t, 'kh1');
  const id = await book(kh, bodyFor(s.vios, s.q1));
  return { ...s, kh, id, nvvh: await bearer(t, 'nvvh-q1') };
}

describe('ca làm việc tối thiểu', () => {
  it('D-62: bắt buộc đếm tiền, chỉ chủ ca mở két một lần và có thể gửi lại cùng khóa', async () => {
    const { rom, q1, nvvh, id } = await confirmedOrder();
    const shiftId = (await schedule(rom, q1)).body.id as string;
    expect((await get(nvvh, '/shifts/current')).body).toMatchObject({ shiftId, openingBalance: null, balance: null });
    expect((await pay(nvvh, id)).body.errors[0].code).toBe('CASH_FLOAT_NOT_OPEN');
    expect((await open(rom, shiftId, { openingBalance: 0 })).status).toBe(403);
    expect((await open(await bearer(t, 'nvvh-q1b'), shiftId, { openingBalance: 0 })).status).toBe(422);
    for (const body of [{}, { openingBalance: -1 }, { openingBalance: 0.5 }, { openingBalance: 1e12 }]) {
      expect((await open(nvvh, shiftId, body)).status).toBe(400);
    }
    const send = () => open(nvvh, shiftId, { openingBalance: 0 }, 'same-open');
    expect((await send()).status).toBe(201);
    expect((await send()).body).toMatchObject({ shiftId, openingBalance: 0 });
    expect((await open(nvvh, shiftId, { openingBalance: 500000 })).body.errors[0].code).toBe('CASH_FLOAT_ALREADY_OPEN');
    expect((await get(nvvh, '/shifts/current')).body.balance).toBe(0);
    expect(await ownerQuery("SELECT 1 FROM audit_event WHERE entity_type = 'CashFloat' AND action = 'OPEN'")).toHaveLength(1);
  });

  it('ROM xếp ca cho NVVH của chi nhánh; trùng ca hoặc sai chi nhánh bị từ chối', async () => {
    const { rom, q1, q3 } = await setup();
    const created = await schedule(rom, q1);
    expect(created.status).toBe(201);
    expect(created.body.staffIds).toHaveLength(1);
    expect((await schedule(rom, q1)).body.errors).toEqual([{ code: 'ASSIGNEE_NOT_ELIGIBLE', target: await customerId('nvvh-q1') }]);
    expect((await schedule(rom, q3)).status).toBe(422);
    expect((await schedule(await bearer(t, 'nvvh-q1'), q1)).status).toBe(403);
    expect((await get(await bearer(t, 'nvvh-q1'), '/shifts')).body.meta.total).toBe(1);
    expect((await get(await bearer(t, 'nvvh-q3'), '/shifts')).body.meta.total).toBe(0);
  });
});

describe('thu cọc tiền mặt (D02)', () => {
  it('P1: tra đơn online nhận ngày sau theo điện thoại, thu cọc tại chi nhánh nhận xe', async () => {
    const { id, nvvh, rom, q1 } = await confirmedOrder();
    const search = '/rental-orders?status=CONFIRMED&q=0900000001';
    expect((await get(nvvh, '/work-queue')).body.pickups).toEqual([]);
    expect((await get(await bearer(t, 'nvvh-q3'), search)).body.items).toEqual([]);
    expect((await get(nvvh, search)).body.items).toMatchObject([{ id, pickupBranchId: q1, deposit: { status: 'PENDING' } }]);
    await openShift(rom, q1, 'nvvh-q1');
    expect((await pay(nvvh, id)).status).toBe(201);
    expect((await get(nvvh, search)).body.items).toMatchObject([{ id, deposit: { status: 'HELD' }, holdExpiresAt: null }]);
  });

  it('P1: không thu sau hạn cọc dù tác vụ hủy đơn chưa chạy', async () => {
    const { id, nvvh, rom, q1 } = await confirmedOrder();
    await openShift(rom, q1, 'nvvh-q1');
    const deadline = (await get(nvvh, '/rental-orders/' + id)).body.holdExpiresAt as string;
    t.clock.advance(Math.ceil((Date.parse(deadline) - t.clock.now().getTime()) / 60000));
    expect((await pay(await bearer(t, 'nvvh-q1'), id)).status).toBe(409);
  });
  it('cần ca đang mở và đúng số tiền; thu xong cọc HELD, hết hạn giữ chỗ; gửi lại không thu hai lần', async () => {
    const { rom, q1, kh, id, nvvh } = await confirmedOrder();
    expect((await pay(nvvh, id)).body.errors).toEqual([{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    await openShift(rom, q1, 'nvvh-q1');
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
    await openShift(s.rom, s.q1, 'nvvh-q1');
    expect((await pay(s.nvvh, s.id)).status).toBe(201);
    const version = (await get(s.nvvh, `/rental-orders/${s.id}`)).body.version as number;
    return { ...s, version };
  }
  const refund = (auth: string, orderId: string, amount: number) =>
    t.http().post('/api/v1/payments/cash').set('Authorization', auth).set('Idempotency-Key', `r-${++key}`).send({ rentalOrderId: orderId, purpose: 'DEPOSIT_REFUND', amount });
  const outgoing = () => ownerQuery(`SELECT amount::int AS amount FROM payment WHERE direction = 'OUT'`);

  it.each([false, true])('P1: nháp cập nhật sau thu, hoàn, thu và chặn gửi bản cũ (đã đếm %s)', async (counted) => {
    const { rom, q1, nvvh, kh, id, vios } = await confirmedOrder();
    await openShift(rom, q1, 'nvvh-q1', 4890000);
    const draft = (await api(nvvh).post('/shift-handovers', undefined, {})).body;
    const path = '/shift-handovers/' + (draft.id as string);
    const edit = (version: number) => t.http().patch('/api/v1' + path).set('Authorization', nvvh)
      .set('If-Match', `"v${version}"`).send({ cashInDrawer: 4890000 });
    const version = counted ? (await edit(1)).body.version as number : 1;
    expect((await pay(nvvh, id)).status).toBe(201);
    expect((await cancel(kh, id, (await get(kh, '/rental-orders/' + id)).body.version)).status).toBe(200);
    expect((await refund(nvvh, id, 4000000)).status).toBe(201);
    const next = await book(await bearer(t, 'kh2'), bodyFor(vios, q1));
    expect((await pay(nvvh, next)).status).toBe(201);
    const fresh = (await get(nvvh, path)).body;
    expect(fresh.summary).toMatchObject({ cashBalance: 10890000, cashCollected: 6000000, pendingPickups: [next] });
    expect(fresh.cashInDrawer).toBeUndefined();
    expect((await get(nvvh, '/shift-handovers?scope=current')).body.items[0].summary).toEqual(fresh.summary);
    expect((await edit(version)).status).toBe(412);
    expect((await api(nvvh).post(path + '/submit', version)).status).toBe(412);
    const sent = (await api(nvvh).post(path + '/submit', fresh.version)).body;
    expect(sent.status).toBe('SUBMITTED');
    await ownerQuery(`INSERT INTO shift (branch_id, staff_id, started_at) VALUES ($1, $2, now() - interval '1 minute')`, [q1, await customerId('nvvh-q1b')]);
    const receiver = await bearer(t, 'nvvh-q1b');
    expect((await api(receiver).post(path + '/acknowledge', sent.version)).body.status).toBe('ACKNOWLEDGED');
    expect((await get(receiver, '/shifts/current')).body.openingBalance).toBe(10890000);
  });

  it('P1: gửi nháp đồng thời với thu cọc chỉ một lệnh thành công', async () => {
    const { rom, q1, nvvh, id } = await confirmedOrder();
    await openShift(rom, q1, 'nvvh-q1');
    const draft = (await api(nvvh).post('/shift-handovers', undefined, {})).body;
    const path = '/shift-handovers/' + (draft.id as string);
    const [paid, sent] = await Promise.all([pay(nvvh, id), api(nvvh).post(path + '/submit', 1)]);
    expect([paid.status, sent.status]).toEqual(paid.status === 201 ? [201, 412] : [422, 200]);
  });

  it('T-75: hai đơn độc lập cùng chi 700.000 đ từ một két 1.000.000 đ, lặp 100 ca', async () => {
    const amount = 700000;
    const { rom, q1, vios, car } = await setup(100 * amount);
    await car(vios, q1);
    await openShift(rom, q1, 'nvvh-q1');
    const collector = await bearer(t, 'nvvh-q1');
    const ids: string[] = [];
    for (const name of ['kh1', 'kh2']) {
      const customer = await bearer(t, name);
      const id = await book(customer, bodyFor(vios, q1));
      expect((await pay(collector, id, 100 * amount)).status).toBe(201);
      const version = (await get(customer, `/rental-orders/${id}`)).body.version as number;
      expect((await cancel(customer, id, version)).body.pendingCashRefund).toBe(100 * amount);
      ids.push(id);
    }
    // Mỗi lượt dùng một ca riêng để không sửa số dư hay xóa giao dịch giữa các lượt.
    await ownerQuery(`INSERT INTO shift (branch_id, staff_id, started_at, ended_at)
      SELECT $1, $2, d, d + interval '1 minute' FROM generate_series(0, 99) k,
      LATERAL (SELECT $3::timestamptz + k * interval '1 minute' - interval '20 seconds' AS d) s`,
    [q1, await customerId('nvvh-q1b'), t.clock.now()]);
    let staff = '';
    for (let i = 0; i < 100; i++) {
      if (i % 10 === 0) staff = await bearer(t, 'nvvh-q1b');
      const shiftId = (await get(staff, '/shifts/current')).body.shiftId as string;
      expect((await open(staff, shiftId, { openingBalance: 1000000 })).status).toBe(201);
      const results = await Promise.all(ids.map((id) => refund(staff, id, amount)));
      expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
      expect(results.find((r) => r.status === 422)!.body.errors).toEqual([{ code: 'INSUFFICIENT_CASH', target: 'cashFloat' }]);
      expect((await get(staff, '/shifts/current')).body.balance).toBe(300000);
      t.clock.advance(1);
    }
    expect(await outgoing()).toHaveLength(100);
  }, 120000);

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
    await openShift(rom, q1, 'nvvh-q1', 4000000);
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
    await openShift(rom, q1, 'nvvh-q1');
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
