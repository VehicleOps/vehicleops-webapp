import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ReturnService } from '../src/modules/rental/return.service';
import { handoverApi, inspectionApi, section } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';

let t: Started;
const { api, fill } = inspectionApi(() => t);
const { deliveredOrder, openShift, sign, recordedInspection } = handoverApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });
afterAll(async () => { await t.app.close(); });

const returns = () => t.app.get(ReturnService);
const order = async (auth: string, id: string) => (await api(auth).get(`/rental-orders/${id}`)).body;
const receive = async (auth: string, id: string, body: object = { odo: 1200, energyLevel: 70 }) => api(auth).post(`/rental-orders/${id}/return`, (await order(auth, id)).version, body);

// Đưa đồng hồ tới `minutes` phút sau giờ trả, rồi đăng nhập lại (token cũ đã hết hạn).
async function afterDue(orderId: string, minutes: number) {
  const [row] = await ownerQuery<{ return_at: Date }>('SELECT return_at FROM rental_order WHERE id = $1', [orderId]);
  t.clock.advance(Math.ceil((row!.return_at.getTime() - t.clock.now().getTime()) / 60_000) + minutes);
  return bearer(t, 'nvvh-q1');
}

const depositRow = async (orderId: string) =>
  (await ownerQuery<{ status: string; deducted: number; holdback: number; debt: number; refunded: number }>(
    'SELECT status, deducted_amount::int AS deducted, holdback_amount::int AS holdback, debt_amount::int AS debt, refunded_amount::int AS refunded FROM deposit WHERE rental_order_id = $1', [orderId]))[0];

async function returnedAndSigned(nvvh: string, orderId: string) {
  expect((await receive(nvvh, orderId)).status).toBe(200);
  const back = await recordedInspection(nvvh, orderId, 'RETURN');
  return sign(nvvh, back.id, back.version);
}

describe('nhận lại xe (R09, R10, R11, V05)', () => {
  it.each([false, true])('V05 sau V06 tính phí đến lúc ROM thu hồi, quá hạn %s', async (overdue) => {
    const { orderId, vehicleId, nvvh } = await deliveredOrder();
    const path = `/vehicles/${vehicleId}`;
    const version = (await api(nvvh).get(path)).body.version as number;
    expect((await api(nvvh).post(path + '/out-of-service', version, { reason: 'Xe bị tạm giữ' })).status).toBe(200);
    expect((await receive(nvvh, orderId)).body.errors[0].code).toBe('RECOVERY_REQUIRED');
    expect((await api(nvvh).post(path + '/recover', version + 1)).status).toBe(403);
    if (overdue) {
      await afterDue(orderId, 110);
      expect(await returns().markOverdue()).toBe(1);
    }
    const rom = await bearer(t, 'rom1');
    expect((await api(rom).post(path + '/restore', version + 1)).status).toBe(422);
    expect((await api(rom).post(path + '/recover', version)).status).toBe(412);
    expect((await api(rom).post(path + '/recover', version + 1)).status).toBe(200);
    expect((await api(rom).post(path + '/recover', version + 2)).status).toBe(409);
    expect((await api(rom).post(path + '/retire', version + 2)).status).toBe(409);
    const staff = await afterDue(orderId, 260);
    expect(await returns().markOverdue()).toBe(0);
    expect((await receive(staff, orderId)).body).toMatchObject({ status: 'RETURNED', lateFee: overdue ? 240000 : 0 });
    expect(await ownerQuery(`SELECT payload->>'transition' AS transition FROM audit_event
      WHERE entity_type = 'RentalOrder' AND entity_id = $1 AND action = 'RETURN'`, [orderId]))
      .toEqual([{ transition: overdue ? 'R11' : 'R10' }]);
    expect(await ownerQuery(`SELECT actual_return_at = (a.payload->>'recoveredAt')::timestamptz AS matched
      FROM rental_order o JOIN audit_event a ON a.entity_id = o.vehicle_id::text WHERE o.id = $1 AND a.action = 'RECOVER'`, [orderId])).toEqual([{ matched: true }]);
    // Khoảng đệm tính từ lúc nhận xe thực tế, không cắt lịch giữ về trước lúc xe về chi nhánh.
    expect(await ownerQuery(`SELECT h.end_at >= o.return_at AS kept FROM vehicle_schedule_hold h JOIN rental_order o ON o.id = h.rental_order_id WHERE o.id = $1`, [orderId])).toEqual([{ kept: true }]);
    const back = await recordedInspection(staff, orderId, 'RETURN');
    const done = await sign(staff, back.id, back.version);
    expect(done.body).toMatchObject({ inspection: { status: 'COMPARED' }, rentalOrder: { status: 'OPERATIONALLY_CLOSED' }, deposit: { refundAmount: 0 } });
  });

  it('TC-VEH-017: ROM vẫn có thể thanh lý xe mất chưa thu hồi sau V06', async () => {
    const { vehicleId, nvvh, rom } = await deliveredOrder();
    const path = `/vehicles/${vehicleId}`;
    const version = (await api(nvvh).get(path)).body.version as number;
    expect((await api(nvvh).post(path + '/out-of-service', version, { reason: 'Xe bị mất' })).status).toBe(200);
    expect((await api(rom).post(path + '/retire', version + 1)).body.status).toBe('RETIRED');
  });

  it('T-77: allowedActions của xe theo vai trò, V06 và thu hồi; danh sách trả cùng kết quả', async () => {
    const { vehicleId, nvvh, rom } = await deliveredOrder();
    const path = `/vehicles/${vehicleId}`;
    const actions = async (auth: string) => (await api(auth).get(path)).body.allowedActions as string[];
    expect(await actions(nvvh)).toEqual(['out-of-service']);
    expect(await actions(rom)).toEqual(['out-of-service']);
    expect(await actions(await bearer(t, 'gd1'))).toEqual([]);
    const version = (await api(nvvh).get(path)).body.version as number;
    expect((await api(nvvh).post(path + '/out-of-service', version, { reason: 'Xe bị tạm giữ' })).status).toBe(200);
    expect(await actions(nvvh)).toEqual([]);
    expect(await actions(rom)).toEqual(['recover', 'retire']);
    const listed = (await api(rom).get('/vehicles?status=OUT_OF_SERVICE')).body.items as { id: string; allowedActions: string[] }[];
    expect(listed.find((v) => v.id === vehicleId)?.allowedActions).toEqual(['recover', 'retire']);
    expect((await api(rom).post(path + '/recover', version + 1)).status).toBe(200);
    expect(await actions(rom)).toEqual([]);
  });

  it('V05 và thu hồi bị chặn nếu thiếu V06 của đơn', async () => {
    const { orderId, vehicleId, nvvh, rom } = await deliveredOrder();
    await ownerQuery("UPDATE vehicle SET status = 'OUT_OF_SERVICE' WHERE id = $1", [vehicleId]);
    const path = `/vehicles/${vehicleId}`;
    const version = (await api(rom).get(path)).body.version as number;
    expect((await api(rom).post(path + '/recover', version)).status).toBe(422);
    expect((await receive(nvvh, orderId)).body.errors[0].code).toBe('V06_REQUIRED');
  });

  it('trả trễ: quá hạn sau ân hạn, phí theo đơn giá đã chốt, xe sang kiểm tra', async () => {
    const { orderId, vehicleId } = await deliveredOrder();
    await afterDue(orderId, 20);
    expect(await returns().markOverdue()).toBe(0);
    const nvvh = await afterDue(orderId, 110);
    expect(await returns().markOverdue()).toBe(1);
    expect(await returns().markOverdue()).toBe(0);
    expect(await order(nvvh, orderId)).toMatchObject({ status: 'OVERDUE', allowedActions: ['return'] });

    expect((await receive(await bearer(t, 'nvvh-q3'), orderId)).status).toBe(403);
    expect((await receive(nvvh, orderId, { odo: 999, energyLevel: 70 })).body.errors).toEqual([{ field: 'odo', code: 'LESS_THAN_PREVIOUS' }]);
    const res = await receive(nvvh, orderId);
    // Trễ 110 phút, trừ ân hạn 30 phút còn 80 phút: hai giờ × 120.000.
    expect(res.body).toMatchObject({ status: 'RETURNED', lateFee: 240000, allowedActions: [] });
    expect(res.headers.etag).toBe(`"v${res.body.version as number}"`);
    expect(await ownerQuery('SELECT status, odometer FROM vehicle WHERE id = $1', [vehicleId])).toEqual([{ status: 'RETURNED_INSPECTING', odometer: 1200 }]);
    expect((await receive(nvvh, orderId)).status).toBe(409);
  });

  it('AC-13: ghi người trả xe khi khác khách; nội bộ đọc được ở đơn và sự cố, khách không', async () => {
    const { orderId, nvvh } = await deliveredOrder();
    expect((await receive(nvvh, orderId, { odo: 1200, energyLevel: 70, returnedByName: 'A' })).status).toBe(400);
    const done = await receive(nvvh, orderId, { odo: 1200, energyLevel: 70, returnedByName: '  Vũ Hà ' });
    expect(done.body).toMatchObject({ returnedByName: 'Vũ Hà', receivedByName: expect.any(String) });
    const listed = (await api(nvvh).get('/rental-orders?status=RETURNED')).body.items as { id: string; returnedByName: string }[];
    expect(listed.find((o) => o.id === orderId)?.returnedByName).toBe('Vũ Hà');
    const mine = (await api(await bearer(t, 'kh1')).get(`/rental-orders/${orderId}`)).body;
    expect(mine).not.toHaveProperty('returnedByName');
    expect(mine).not.toHaveProperty('receivedByName');
    const created = await t.http().post('/api/v1/incidents').set('Authorization', nvvh).set('Idempotency-Key', randomUUID())
      .send({ type: 'DAMAGE', description: 'Trầy cản sau khi nhận lại', rentalOrderId: orderId });
    expect(created.status).toBe(201);
    const names = { customerName: done.body.customerName, returnedByName: 'Vũ Hà', receivedByName: done.body.receivedByName };
    expect((await api(nvvh).get(`/incidents/${created.body.id as string}`)).body).toMatchObject(names);
    expect((await api(nvvh).get('/incidents')).body.items[0]).toMatchObject(names);
  });

  it('trả ở chi nhánh khác: xe chuyển về chi nhánh trả', async () => {
    const s = await deliveredOrder();
    await ownerQuery('UPDATE rental_order SET return_branch_id = $2 WHERE id = $1', [s.orderId, s.q3]);
    expect((await receive(s.nvvh, s.orderId)).status).toBe(403);
    expect((await receive(await bearer(t, 'nvvh-q3'), s.orderId)).status).toBe(200);
    expect(await ownerQuery('SELECT managing_branch_id FROM vehicle WHERE id = $1', [s.vehicleId])).toEqual([{ managing_branch_id: s.q3 }]);
  });
});

describe('đối chiếu và quyết toán cọc (K05, R12, D05 đến D09)', () => {
  it('T-73, T-74: trả đúng hạn, không hư hỏng: giữ cọc dự phòng 30%, phần còn lại chờ hoàn; hết hạn giữ thì tất toán', async () => {
    const { orderId, q1, nvvh } = await deliveredOrder();
    const done = await returnedAndSigned(nvvh, orderId);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ inspection: { status: 'COMPARED' }, rentalOrder: { status: 'OPERATIONALLY_CLOSED' }, deposit: { status: 'HOLDBACK', holdbackAmount: 1500000, refundAmount: 3500000, debtAmount: 0 }, incidentIds: [], differences: [] });
    expect((await order(nvvh, orderId)).pendingCashRefund).toBe(3500000);

    const pay = (auth: string, amount: number) => t.http().post('/api/v1/payments/cash').set('Authorization', auth).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: orderId, purpose: 'DEPOSIT_REFUND', amount });
    expect((await pay(nvvh, 3500001)).status).toBe(422);
    expect((await pay(nvvh, 3500000)).status).toBe(201);

    expect(await returns().closeDueDeposits()).toBe(0);
    t.clock.advance(15 * 24 * 60 + 1);
    expect(await returns().closeDueDeposits()).toBe(1);
    const later = await bearer(t, 'nvvh-q1');
    expect(await order(later, orderId)).toMatchObject({ status: 'SETTLED', pendingCashRefund: 1500000, deposit: { status: 'REFUNDED' } });
    await openShift(await bearer(t, 'rom1'), q1, 'nvvh-q1');
    const denied = await pay(later, 1500000);
    expect(denied.status).toBe(422);
    expect(denied.body.errors).toEqual([{ code: 'INSUFFICIENT_CASH', target: 'cashFloat' }]);
    expect((await api(later).get('/shifts/current')).body.balance).toBe(0);
    expect(await order(later, orderId)).toMatchObject({ pendingCashRefund: 1500000 });
    expect(await depositRow(orderId)).toMatchObject({ refunded: 3500000 });
    await openShift(await bearer(t, 'rom1'), q1, 'nvvh-q1b', 2000000);
    const next = await bearer(t, 'nvvh-q1b');
    expect((await pay(next, 1500000)).status).toBe(201);
    expect((await api(next).get('/shifts/current')).body.balance).toBe(500000);
    expect(await depositRow(orderId)).toMatchObject({ status: 'REFUNDED', refunded: 5000000 });
    expect((await api(later).get('/refunds')).body.items.map((r: { reason: string; status: string }) => [r.reason, r.status])).toEqual([['DEPOSIT_SETTLEMENT', 'SUCCEEDED'], ['DEPOSIT_SETTLEMENT', 'SUCCEEDED']]);
  });

  it('phí trễ trả tại quầy trước khi ký biên bản thì không trừ vào cọc', async () => {
    const { orderId } = await deliveredOrder();
    const nvvh = await afterDue(orderId, 110);
    await openShift(await bearer(t, 'rom1'), (await ownerQuery<{ id: string }>('SELECT return_branch_id AS id FROM rental_order WHERE id = $1', [orderId]))[0]!.id, 'nvvh-q1');
    await receive(nvvh, orderId);
    const fee = (await api(nvvh).get(`/rental-orders/${orderId}/deposit`)).body.deductions.find((d: { kind: string }) => d.kind === 'LATE_FEE') as { id: string; amount: number };
    const paid = await t.http().post('/api/v1/payments/cash').set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: orderId, purpose: 'CHARGE', orderChargeId: fee.id, amount: fee.amount });
    expect(paid.status).toBe(201);
    const back = await recordedInspection(nvvh, orderId, 'RETURN');
    expect((await sign(nvvh, back.id, back.version)).body.deposit).toMatchObject({ holdbackAmount: 1500000, refundAmount: 3500000 });
  });

  it('phí trễ lớn hơn cọc: công nợ, không hoàn', async () => {
    const { orderId } = await deliveredOrder();
    const nvvh = await afterDue(orderId, 10 * 24 * 60 + 20);
    const done = await returnedAndSigned(nvvh, orderId);
    expect(done.body.deposit).toMatchObject({ status: 'DEBT', debtAmount: 3000000, holdbackAmount: 0, refundAmount: 0 });
    expect(await depositRow(orderId)).toMatchObject({ status: 'DEBT', deducted: 5000000, debt: 3000000 });
    expect((await api(nvvh).get(`/rental-orders/${orderId}/deposit`)).body).toMatchObject({ pendingCashRefund: 0, deductions: [{ kind: 'RENTAL', status: 'PAID' }, { kind: 'LATE_FEE', amount: 8000000, status: 'APPLIED' }] });
    expect(await ownerQuery(`SELECT notif_type FROM notification WHERE ref_id = $1 AND notif_type = 'DEPOSIT_DEDUCTED'`, [orderId])).toHaveLength(1);
  });

  it('hư hỏng mới thành sai lệch có ảnh và sự cố; còn sự cố thì giữ toàn bộ cọc và chưa hoàn (D-43)', async () => {
    const { orderId, nvvh } = await deliveredOrder();
    await receive(nvvh, orderId);
    const id = randomUUID();
    await api(nvvh).put(`/inspections/${id}`, { rentalOrderId: orderId, type: 'RETURN' });
    const { photos } = await fill(nvvh, id);
    const damaged = await api(nvvh).put(`/inspections/${id}/sections/NGOAI_THAT`, section('NGOAI_THAT', photos.slice(1), { items: [{ code: 'VO', condition: 'DAMAGED', note: 'Móp cản sau' }] }));
    const recorded = await api(nvvh).post(`/inspections/${id}/submit`, damaged.body.version);
    const done = await sign(nvvh, id, recorded.body.version);
    expect(done.body.incidentIds).toHaveLength(1);
    expect(done.body.deposit).toMatchObject({ status: 'HOLDBACK', holdbackAmount: 5000000, refundAmount: 0 });
    expect(await order(nvvh, orderId)).toMatchObject({ pendingCashRefund: 0, deposit: { awaitingIncident: true } });
    expect(done.body.differences).toEqual([expect.objectContaining({ group: 'NGOAI_THAT', code: 'VO', before: 'OK', after: 'DAMAGED', note: 'Móp cản sau' })]);
    expect(await ownerQuery(`SELECT i.status, i.incident_type, (SELECT count(*)::int FROM discrepancy_evidence e WHERE e.discrepancy_id = d.id) AS photos FROM inspection_discrepancy d JOIN incident i ON i.id = d.incident_id WHERE d.detected_inspection_id = $1`, [id]))
      .toEqual([{ status: 'RECORDED', incident_type: 'DAMAGE', photos: 4 }]);
    const kh = await bearer(t, 'kh1');
    expect((await api(kh).get(`/inspections/${id}/diff`)).body).toMatchObject({ odoDelta: 0, differences: [{ code: 'VO' }] });

    t.clock.advance(15 * 24 * 60 + 1);
    expect(await returns().closeDueDeposits()).toBe(0);
    await ownerQuery(`UPDATE incident SET status = 'CLOSED' WHERE rental_order_id = $1`, [orderId]);
    expect(await returns().closeDueDeposits()).toBe(1);
  });
});

describe('khách không đồng ý biên bản nhận lại (K03, K07)', () => {
  async function escalated() {
    const s = await deliveredOrder();
    await receive(s.nvvh, s.orderId);
    const back = await recordedInspection(s.nvvh, s.orderId, 'RETURN');
    const disputed = await api(s.nvvh).post(`/inspections/${back.id}/dispute`, back.version, { reason: 'Vết trầy có từ trước' });
    const sent = await api(s.nvvh).post(`/inspections/${back.id}/escalate`, disputed.body.version);
    return { ...s, rom: await bearer(t, 'rom1'), id: back.id, version: sent.body.version as number };
  }

  it('ROM yêu cầu lập lại: biên bản về nhân viên, đơn chưa đóng', async () => {
    const { id, version, rom, nvvh, orderId } = await escalated();
    expect((await api(rom).get(`/inspections/${id}`)).body.allowedActions).toEqual(['confirm-with-objection', 'request-revision']);
    expect((await api(nvvh).post(`/inspections/${id}/request-revision`, version, { note: 'Chụp lại' })).status).toBe(403);
    const res = await api(rom).post(`/inspections/${id}/request-revision`, version, { note: 'Chụp lại cản sau' });
    expect(res.body).toMatchObject({ status: 'IN_PROGRESS', decision: { kind: 'REQUEST_REVISION', decidedByName: expect.any(String) } });
    expect((await api(rom).post(`/inspections/${id}/request-revision`, version + 1, { note: 'Lần nữa' })).status).toBe(409);
    expect((await order(nvvh, orderId)).status).toBe('RETURNED');
  });

  it('ROM xác nhận kèm ý kiến: đối chiếu và quyết toán như khi khách ký', async () => {
    const { id, version, rom, orderId, nvvh } = await escalated();
    const res = await api(rom).post(`/inspections/${id}/confirm-with-objection`, version, { note: 'Đối chiếu ảnh bàn giao' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'COMPARED', decision: { kind: 'CONFIRM_WITH_OBJECTION' } });
    expect((await order(nvvh, orderId)).status).toBe('OPERATIONALLY_CLOSED');
    expect((await depositRow(orderId))!.status).toBe('HOLDBACK');
    expect((await api(nvvh).get(`/inspections/${id}`)).body).toMatchObject({ objection: { reason: 'Vết trầy có từ trước' }, customerSignatureFileId: null });
  });
});

describe('công nợ (D12, D14, D15, R13)', () => {
  // Trả trễ mười ngày: nợ 3.000.000. Mở ca mới sau khi tua đồng hồ.
  async function inDebt() {
    const s = await deliveredOrder();
    const nvvh = await afterDue(s.orderId, 10 * 24 * 60 + 20);
    await returnedAndSigned(nvvh, s.orderId);
    const rom = await bearer(t, 'rom1');
    await openShift(rom, s.q1, 'nvvh-q1');
    const [deposit] = await ownerQuery<{ id: string }>('SELECT id FROM deposit WHERE rental_order_id = $1', [s.orderId]);
    const pay = (amount: number) => t.http().post('/api/v1/payments/cash').set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: s.orderId, purpose: 'DEBT', amount });
    // Trigger của nhóm so mốc giữ cọc với giờ thật của CSDL.
    const expire = () => ownerQuery(`UPDATE deposit SET holdback_until = now() - interval '1 day' WHERE id = $1`, [deposit!.id]);
    return { ...s, nvvh, rom, depositId: deposit!.id, pay, expire };
  }

  it('trả một phần rồi ROM xóa nợ còn lại sau thời gian giữ', async () => {
    const { orderId, rom, nvvh, depositId, pay, expire } = await inDebt();
    expect((await pay(3000001)).body.errors).toEqual([{ code: 'AMOUNT_OUT_OF_RANGE', target: 'amount' }]);
    expect((await pay(1000000)).body).toMatchObject({ depositStatus: 'DEBT', debtAmount: 2000000 });
    expect((await order(nvvh, orderId)).deposit.debtAmount).toBe(2000000);

    const detail = await api(rom).get(`/deposits/${depositId}`);
    expect(detail.body).toMatchObject({ status: 'DEBT', debtAmount: 2000000, overdueDebt: false, debtSince: expect.any(String), deductions: [{ reason: 'Phí trả xe trễ', amount: 8000000 }] });
    const writeOff = (version: number) => api(rom).post(`/deposits/${depositId}/write-off`, version, { reason: 'Không liên lạc được khách' });
    expect((await writeOff(detail.body.version)).body.errors).toEqual([{ code: 'DEBT_WITHIN_HOLD_PERIOD', target: 'deposit' }]);
    await expire();
    expect(await returns().closeDueDeposits()).toBe(0);
    const version = (await api(rom).get(`/deposits/${depositId}`)).body.version as number;
    expect((await api(nvvh).post(`/deposits/${depositId}/write-off`, version, { reason: 'Không được phép' })).status).toBe(403);
    const done = await writeOff(version);
    expect(done.body).toMatchObject({ status: 'WRITTEN_OFF', debtAmount: 0, writtenOff: { reason: 'Không liên lạc được khách' } });
    expect((await order(nvvh, orderId)).status).toBe('SETTLED');
    expect((await api(rom).get('/deposits?status=WRITTEN_OFF')).body.meta.total).toBe(1);
  });

  it('trả đủ thì chờ hết thời gian giữ mới đóng nợ và tất toán', async () => {
    const { orderId, nvvh, pay, expire } = await inDebt();
    expect((await pay(3000000)).body.debtAmount).toBe(0);
    expect((await pay(1)).body.errors).toEqual([{ code: 'NO_OUTSTANDING_DEBT', target: 'rentalOrder' }]);
    expect(await returns().closeDueDeposits()).toBe(0);
    await expire();
    expect(await returns().closeDueDeposits()).toBe(1);
    expect(await order(nvvh, orderId)).toMatchObject({ status: 'SETTLED', deposit: { status: 'CLEARED', debtAmount: 0 } });
  });
});
