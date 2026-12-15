import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HandoversService } from '../src/modules/finance/handovers.service';
import { AssignmentsService } from '../src/modules/incident/assignments.service';
import { startOfVnDay, vnDateOf } from '../src/platform/vn-date';
import { handoverApi, inspectionApi } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { at, branch, customerId, rentalApi } from './rental-fixtures';

let t: Started;
const { api } = inspectionApi(() => t);
const { setup } = rentalApi(() => t);
const { deliveredOrder, openShift, recordedInspection, sign } = handoverApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });
afterAll(async () => { await t.app.close(); });

const shift = async (email: string, branchId: string, startedMinutesAgo: number) =>
  ownerQuery(`INSERT INTO shift (branch_id, staff_id, started_at, ended_at) VALUES ($1, $2, now() - $3 * interval '1 minute', now() + interval '8 hours')`,
    [branchId, await customerId(email), startedMinutesAgo]);

describe('bàn giao ca (H01 đến H07)', () => {
  async function world() {
    const { rom, q1 } = await setup();
    await shift('nvvh-q1', q1, 240);
    const from = await bearer(t, 'nvvh-q1');
    const to = await bearer(t, 'nvvh-q1b');
    const created = await api(from).post('/shift-handovers', undefined, {});
    expect(created.status).toBe(201);
    return { rom, q1, from, to, path: '/shift-handovers/' + (created.body.id as string), created: created.body };
  }

  it('chờ từ lúc ca trước lập nháp, không tự mở két hay lập bàn giao trước khi nhận', async () => {
    const { from, to, q1, path, created } = await world();
    await shift('nvvh-q1b', q1, 1);
    const current = (await api(to).get('/shifts/current')).body;
    expect(current.pendingHandoverId).toBe(created.id);
    const open = () => t.http().post('/api/v1/shifts/' + (current.shiftId as string) + '/open')
      .set('Authorization', to).set('Idempotency-Key', randomUUID()).send({ openingBalance: 500000 });
    const blocked = [{ code: 'HANDOVER_REQUIRED', target: 'shift' }];
    expect((await open()).body.errors).toEqual(blocked);
    const sent = await api(from).post(path + '/submit', 1);
    expect((await api(to).post('/shift-handovers', undefined, {})).body.errors).toEqual(blocked);
    expect((await open()).body.errors).toEqual(blocked);
    expect((await api(to).post(path + '/acknowledge', sent.body.version)).body.status).toBe('ACKNOWLEDGED');
    expect((await api(to).post('/shift-handovers', undefined, {})).status).toBe(201);
  });

  it('nháp của ca đã kết thúc từ ngày trước không chặn mở két đầu ngày', async () => {
    const { q1 } = await world();
    t.clock.advance(48 * 60);
    const now = t.clock.now();
    await ownerQuery(`INSERT INTO shift (branch_id, staff_id, started_at, ended_at)
      VALUES ($1, $2, $3::timestamptz - interval '1 minute', $3::timestamptz + interval '8 hours')`,
    [q1, await customerId('nvvh-q1b'), now]);
    const to = await bearer(t, 'nvvh-q1b');
    const current = (await api(to).get('/shifts/current')).body;
    expect(current.pendingHandoverId).toBeNull();
    const opened = await t.http().post('/api/v1/shifts/' + (current.shiftId as string) + '/open')
      .set('Authorization', to).set('Idempotency-Key', randomUUID()).send({ openingBalance: 200000 });
    expect(opened.body).toMatchObject({ openingBalance: 200000, balance: 200000 });
  });

  it('H02 đồng thời với mở két ca sau vẫn chỉ chuyển tiền qua H03 một lần', async () => {
    const { from, to, q1, path } = await world();
    await shift('nvvh-q1b', q1, 1);
    const shiftId = (await api(to).get('/shifts/current')).body.shiftId as string;
    const patch = await t.http().patch('/api/v1' + path).set('Authorization', from).set('If-Match', '"v1"').send({ cashInDrawer: 320000 });
    const [sent, opened] = await Promise.all([
      api(from).post(path + '/submit', patch.body.version),
      t.http().post('/api/v1/shifts/' + shiftId + '/open').set('Authorization', to).set('Idempotency-Key', randomUUID()).send({ openingBalance: 0 }),
    ]);
    expect(opened.body.errors).toEqual([{ code: 'HANDOVER_REQUIRED', target: 'shift' }]);
    expect((await api(to).post(path + '/acknowledge', sent.body.version)).status).toBe(200);
    expect((await api(to).get('/shifts/current')).body).toMatchObject({ openingBalance: 320000, balance: 320000, pendingHandoverId: null });
  });

  it('nháp có sẵn không cản nhận, chỉ được gửi sau khi xử lý chênh lệch', async () => {
    const { q1, rom } = await setup();
    await shift('nvvh-q1', q1, 240);
    await shift('nvvh-q1b', q1, 1);
    const from = await bearer(t, 'nvvh-q1');
    const to = await bearer(t, 'nvvh-q1b');
    const draft = (await api(to).post('/shift-handovers', undefined, { notes: 'Kiểm lại xe' })).body;
    const outgoing = '/shift-handovers/' + (draft.id as string);
    const edited = await t.http().patch('/api/v1' + outgoing).set('Authorization', to).set('If-Match', '"v1"').send({ cashInDrawer: 10000 });
    const path = '/shift-handovers/' + ((await api(from).post('/shift-handovers', undefined, {})).body.id as string);
    const sent = await api(from).post(path + '/submit', 1);
    const submit = () => api(to).post(outgoing + '/submit', edited.body.version);
    expect((await submit()).body.errors[0].code).toBe('HANDOVER_REQUIRED');
    const reported = await api(to).post(path + '/discrepancies', sent.body.version, { items: [{ type: 'CASH', description: 'Kiểm tiền', countedValue: 450000 }] });
    expect(reported.body.status).toBe('DISCREPANCY');
    expect((await submit()).body.errors[0].code).toBe('HANDOVER_REQUIRED');
    expect((await api(rom).post(path + '/resolve', reported.body.version, { resolution: 'Đã kiểm lại' })).body.status).toBe('RESOLVED');
    expect((await submit()).status).toBe(412);
    const refreshed = (await api(to).get(outgoing)).body;
    expect(refreshed.cashInDrawer).toBeUndefined();
    expect(refreshed).toMatchObject({ status: 'DRAFT', notes: 'Kiểm lại xe', summary: { cashBalance: 450000 } });
    expect((await api(to).post(outgoing + '/submit', refreshed.version)).body).toMatchObject({ status: 'SUBMITTED', summary: { cashBalance: 450000 } });
  });

  it('lập, sửa, gửi, người khác tiếp nhận; người gửi không tự nhận', async () => {
    const { from, to, q1, path, created } = await world();
    expect(created).toMatchObject({ status: 'DRAFT', submittedAt: null, deadlineAt: null, allowedActions: ['submit', 'edit'] });
    expect((await api(from).post('/shift-handovers', undefined, {})).status).toBe(422);
    const patched = await t.http().patch('/api/v1' + path).set('Authorization', from).set('If-Match', '"v1"').send({ notes: 'Xe 2 cần rửa', cashInDrawer: 500000 });
    expect(patched.body).toMatchObject({ notes: 'Xe 2 cần rửa', cashInDrawer: 500000 });
    expect((await api(to).post(path + '/submit', patched.body.version)).status).toBe(403);
    const sent = await api(from).post(path + '/submit', patched.body.version);
    expect(sent.body).toMatchObject({ status: 'SUBMITTED', cashInDrawer: 500000 });
    expect((await api(to).get('/shift-handovers')).body.items).toContainEqual(expect.objectContaining({ id: created.id, status: 'SUBMITTED' }));
    expect(sent.body.deadlineAt).toEqual(expect.any(String));
    expect((await api(from).post(path + '/acknowledge', sent.body.version)).status).toBe(403);
    expect((await api(to).post(path + '/acknowledge', sent.body.version)).body.errors).toEqual([{ code: 'NO_OPEN_SHIFT', target: 'shift' }]);
    await shift('nvvh-q1b', q1, 1);
    const done = await api(to).post(path + '/acknowledge', sent.body.version);
    expect(done.body).toMatchObject({ status: 'ACKNOWLEDGED', receiverName: 'Lê Hoa', allowedActions: [] });
    expect(await ownerQuery('SELECT opening_balance::int AS opened FROM cash_float f JOIN shift s ON s.id=f.shift_id WHERE s.staff_id=$1', [await customerId('nvvh-q1b')])).toEqual([{ opened: 500000 }]);
  });

  it.each([0, 450000])('H04 giữ đúng số thực đếm %i và không tạo chênh lệch giả', async (countedValue) => {
    const { rom, from, to, q1, path, created } = await world();
    const patch = await t.http().patch('/api/v1' + path).set('Authorization', from).set('If-Match', '"v1"').send({ cashInDrawer: 500000 });
    const sent = await api(from).post(path + '/submit', patch.body.version);
    await shift('nvvh-q1b', q1, 1);
    const cash = { type: 'CASH', description: 'Đối chiếu tiền mặt' };
    const report = (items: object[]) => api(to).post(path + '/discrepancies', sent.body.version, { items });
    for (const items of [[cash], [{ ...cash, countedValue: null }], [{ ...cash, countedValue: 500000 }], [{ ...cash, countedValue: 1 }, { ...cash, countedValue: 2 }]]) {
      expect((await report(items)).status).toBe(400);
    }
    const reported = await report([{ ...cash, countedValue }]);
    expect(reported.body.comparison).toMatchObject([{ declaredValue: 500000, countedValue, difference: countedValue - 500000 }]);
    expect(await ownerQuery('SELECT expected_value::int AS expected, actual_value::int AS actual FROM handover_discrepancy WHERE handover_id=$1', [created.id]))
      .toEqual([{ expected: 500000, actual: countedValue }]);
    expect((await api(rom).post(path + '/resolve', reported.body.version, { resolution: 'Đã kiểm đếm lại' })).body.status).toBe('RESOLVED');
    expect((await api(to).get('/shifts/current')).body).toMatchObject({ openingBalance: countedValue, balance: countedValue });
  });

  it('chênh lệch rồi quản lý giải quyết', async () => {
    const { rom, from, to, q1, path } = await world();
    const sent = await api(from).post(path + '/submit', 1);
    await shift('nvvh-q1b', q1, 1);
    const reported = await api(to).post(path + '/discrepancies', sent.body.version, { items: [{ type: 'CASH', description: 'Thiếu tiền lẻ', countedValue: 20000 }, { type: 'KEYS', description: 'Thiếu một chìa' }] });
    expect(reported.body).toMatchObject({ status: 'DISCREPANCY', reportedByName: 'Lê Hoa', comparison: [{ type: 'CASH', declaredValue: 0, countedValue: 20000, difference: 20000 }, { type: 'KEYS', declaredValue: null }] });
    expect((await api(to).post('/shift-handovers', undefined, {})).body.errors[0].code).toBe('HANDOVER_REQUIRED');
    expect((await api(to).post(path + '/resolve', reported.body.version, { resolution: 'Đã tìm thấy' })).status).toBe(403);
    const resolved = await api(rom).post(path + '/resolve', reported.body.version, { resolution: 'Đã tìm thấy chìa' });
    expect(resolved.body).toMatchObject({ status: 'RESOLVED', resolvedByName: 'Phạm Long', resolution: 'Đã tìm thấy chìa' });
    expect((await api(to).get('/shifts/current')).body).toMatchObject({ openingBalance: 20000, balance: 20000 });
  });

  it('quá hạn thì chuyển quản lý; phải chỉ định người nhận hợp lệ', async () => {
    const { from, path } = await world();
    await api(from).post(path + '/submit', 1);
    const service = t.app.get(HandoversService);
    expect(await service.escalateOverdue()).toBe(0);
    t.clock.advance(61);
    expect(await service.escalateOverdue()).toBe(1);
    const fresh = await bearer(t, 'rom1');
    const late = (await api(fresh).get(path)).body;
    expect(late).toMatchObject({ status: 'ESCALATED', allowedActions: ['resolve'] });
    expect((await api(fresh).post(path + '/resolve', late.version, { resolution: 'Chỉ định' })).status).toBe(400);
    expect((await api(fresh).post(path + '/resolve', late.version, { resolution: 'Chỉ định', assigneeId: await customerId('nvvh-q1') })).status).toBe(400);
    const done = await api(fresh).post(path + '/resolve', late.version, { resolution: 'Chỉ định', assigneeId: await customerId('nvvh-q1b') });
    expect(done.body).toMatchObject({ status: 'RESOLVED', assigneeName: 'Lê Hoa' });
  });
});

describe('phân công, vi phạm giao thông, quá hạn xác minh', () => {
  it('đối soát chỉ khớp trong thời gian thuê; xác nhận tạo sự cố vi phạm', async () => {
    const { orderId, rom } = await deliveredOrder();
    const [car] = await ownerQuery<{ plate: string }>('SELECT v.plate_number AS plate FROM rental_order o JOIN vehicle v ON v.id=o.vehicle_id WHERE o.id=$1', [orderId]);
    const notice = { plate: car!.plate, violatedAt: new Date().toISOString(), location: 'Ngã tư Phú Nhuận', violationCode: 'VUOT_DEN', dueAt: at(10), amount: 900000 };
    const send = (body: object) => api(rom).post('/traffic-violations/reconciliations', undefined, body);
    expect((await send({ ...notice, location: undefined })).status).toBe(400);
    expect((await send({ ...notice, plate: '99Z-999.99' })).body.result).toBe('PLATE_NOT_FOUND');
    expect((await send({ ...notice, violatedAt: '2020-01-01T00:00:00Z' })).body.result).toBe('OUTSIDE_RENTAL');
    const matched = await send(notice);
    expect(matched.body).toMatchObject({ result: 'MATCHED', rentalOrderId: orderId, customer: { fullName: 'Lê Thảo' } });
    const confirm = () => api(rom).post(`/traffic-violations/${matched.body.id}/confirm`, undefined, {});
    const done = await confirm();
    expect(done.body).toMatchObject({ status: 'CONFIRMED', suggestedDeductionAmount: 900000 });
    expect((await confirm()).status).toBe(409);
    expect((await api(rom).get('/incidents/' + (done.body.incidentId as string))).body).toMatchObject({ type: 'TRAFFIC_VIOLATION', status: 'RECORDED', source: 'SYSTEM' });
  });

  it('sự cố quá hạn V báo quản lý một lần; phân công theo cặp nhân viên, việc', async () => {
    const { vios, q1, car } = await setup();
    const vehicleId = await car(vios, q1);
    const nvvh = await bearer(t, 'nvvh-q1');
    const incident = await t.http().post('/api/v1/incidents').set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ vehicleId, type: 'DAMAGE', description: 'Xước cửa sau' });
    const service = t.app.get(AssignmentsService);
    expect(await service.alertOverdue()).toBe(0);
    t.clock.advance(7 * 60);
    expect([await service.alertOverdue(), await service.alertOverdue()]).toEqual([1, 0]);

    const boss = await bearer(t, 'rom1');
    const staffId = await customerId('nvvh-q1b');
    const body = { targetType: 'INCIDENT', targetId: incident.body.id, staffId };
    expect((await api(boss).post('/assignments', undefined, { ...body, staffId: await customerId('nvvh-q3') })).status).toBe(400);
    const given = await api(boss).post('/assignments', undefined, body);
    expect(given.body).toMatchObject({ id: `INCIDENT:${incident.body.id}:${staffId}`, status: 'ASSIGNED', staffName: 'Lê Hoa' });
    expect((await api(boss).post('/assignments', undefined, body)).body.code).toBe('ALREADY_ASSIGNED');
    const other = await bearer(t, 'nvvh-q1b');
    expect((await api(other).get('/assignments')).body.items).toHaveLength(1);
    expect((await api(other).get('/work-queue')).body).toMatchObject({
      incidentsToVerify: [{ incidentId: incident.body.id }], incidentActions: [],
    });
    expect((await api(await bearer(t, 'nvvh-q1')).post(`/assignments/${given.body.id}/complete`)).status).toBe(403);
    expect((await api(other).post(`/assignments/${given.body.id}/complete`)).status).toBe(409);
    const path = '/incidents/' + (incident.body.id as string);
    expect((await api(other).post(path + '/verify', 1, { findings: 'Đã kiểm tra vết xước cửa sau' })).status).toBe(200);
    await expect.poll(async () => (await api(boss).get(path)).body.status, { timeout: 15_000 }).toBe('PROPOSAL');
    expect((await api(boss).post(path + '/decision', 3, { decision: 'APPROVE' })).status).toBe(200);
    const complete = () => api(other).post(`/assignments/${given.body.id}/complete`);
    expect((await complete()).body).toMatchObject({ id: given.body.id, status: 'DONE' });
    expect((await complete()).status).toBe(409);
  });
});

describe('gia hạn (R08)', () => {
  const settled = async (auth: string, requestId: string) => {
    const get = () => api(auth).get('/reservation-requests/' + requestId);
    await expect.poll(async () => (await get()).body.status, { timeout: 20_000 }).not.toBe('QUEUED');
    return (await get()).body;
  };
  const extend = (auth: string, orderId: string, returnAt: string) =>
    t.http().post(`/api/v1/rental-orders/${orderId}/extend`).set('Authorization', auth).set('Idempotency-Key', randomUUID()).send({ returnAt });

  it('giữ giá đã chốt, kéo lịch giữ kèm đệm, tạo phí chờ thu; trùng đơn kế tiếp thì từ chối', async () => {
    const { orderId, vehicleId, q1 } = await deliveredOrder();
    const kh = await bearer(t, 'kh1');
    const quote = await api(kh).post('/rental-orders/quote', undefined, { rentalOrderId: orderId, returnAt: at(4) });
    expect(quote.body).toMatchObject({ extensionAmount: 1600000, extraDays: 2 });
    expect((await extend(kh, orderId, at(1))).status).toBe(400);
    const done = await settled(kh, (await extend(kh, orderId, at(4))).body.requestId);
    expect(done).toMatchObject({ status: 'SUCCEEDED', extensionAmount: 1600000, newReturnAt: at(4) });
    expect((await api(kh).get('/rental-orders/' + orderId)).body).toMatchObject({ returnAt: at(4), extensionAmount: 1600000 });
    expect(await ownerQuery('SELECT end_at FROM vehicle_schedule_hold WHERE rental_order_id=$1 AND is_active', [orderId])).toEqual([{ end_at: new Date(at(4, 120)) }]);
    expect(await ownerQuery(`SELECT amount::int AS amount, status FROM order_charge WHERE charge_type='EXTENSION'`)).toEqual([{ amount: 1600000, status: 'PENDING' }]);

    await ownerQuery(`INSERT INTO rental_order (id, customer_id, model_id, vehicle_id, pickup_branch_id, return_branch_id, channel, status, pickup_at, return_at)
      SELECT gen_random_uuid(), $2, v.model_id, v.id, $3, $3, 'ONLINE', 'CONFIRMED', $4, $5 FROM vehicle v WHERE v.id=$1`, [vehicleId, await customerId('kh2'), q1, at(6), at(7)]);
    await ownerQuery(`INSERT INTO vehicle_schedule_hold (vehicle_id, rental_order_id, start_at, end_at) SELECT vehicle_id, id, pickup_at, return_at FROM rental_order WHERE customer_id=$1`, [await customerId('kh2')]);
    const refused = await settled(kh, (await extend(kh, orderId, at(7))).body.requestId);
    expect(refused).toMatchObject({ status: 'REJECTED', reason: 'SCHEDULE_CONFLICT', maxReturnAt: at(6, -120) });
  });
});

describe('dòng thời gian, đánh giá, nhắc nợ, báo cáo, sự kiện đẩy', () => {
  it('kỳ 168 giờ gồm cả ngày cuối chưa trọn, mốc kết thúc đúng 0 giờ không thêm ngày', async () => {
    const { orderId, rom } = await deliveredOrder();
    const [row] = await ownerQuery<{ created_at: Date }>('SELECT created_at FROM rental_order WHERE id=$1', [orderId]);
    const date = vnDateOf(row!.created_at);
    const start = startOfVnDay(date).getTime();
    const to = Math.min(start + 86400_000 - 1, row!.created_at.getTime() + 60_000);
    const report = async (end: number) => (await api(rom).get('/reports/operations?' + new URLSearchParams({
      from: new Date(end - 7 * 86400_000).toISOString(), to: new Date(end).toISOString(),
    }).toString())).body;
    const partial = await report(to);
    expect(partial.series).toHaveLength(8);
    expect(partial.kpis.orders.value).toBe(1);
    expect(partial.series.at(-1)).toMatchObject({ date, orders: 1, revenue: partial.kpis.revenue.value });
    const midnight = await report(startOfVnDay('2026-03-01').getTime());
    expect(midnight.series).toHaveLength(7);
    expect(midnight.series.at(-1).date).toBe('2026-02-28');
  });

  it('khách không thấy tên nhân viên; đánh giá một lần sau khi đóng vận hành', async () => {
    const { orderId, vehicleId, nvvh, rom } = await deliveredOrder();
    const kh = await bearer(t, 'kh1');
    const review = () => api(kh).post(`/rental-orders/${orderId}/reviews`, undefined, { rating: 4, ratings: { vehicle: 5 }, comments: { overall: 'Xe sạch' } });
    expect((await review()).body.errors).toEqual([{ code: 'ORDER_NOT_RETURNED', target: 'rentalOrder' }]);
    const version = (await api(nvvh).get('/rental-orders/' + orderId)).body.version as number;
    await api(nvvh).post(`/rental-orders/${orderId}/return`, version, { odo: 1200, energyLevel: 40 });
    const back = await recordedInspection(nvvh, orderId, 'RETURN');
    await sign(nvvh, back.id, back.version);
    expect((await api(kh).get('/rental-orders/' + orderId)).body.allowedActions).toContain('review');
    expect((await review()).status).toBe(201);
    expect((await review()).body.code).toBe('ALREADY_REVIEWED');

    const mine = (await api(kh).get(`/rental-orders/${orderId}/timeline`)).body.items as { actor: string; actorName?: string; transition: string }[];
    expect(mine.map((i) => i.transition)).toEqual(expect.arrayContaining(['R02', 'R07', 'R10', 'R12']));
    expect(mine.every((i) => ['YOU', 'STAFF', 'SYSTEM'].includes(i.actor) && i.actorName === undefined)).toBe(true);
    const staff = (await api(nvvh).get(`/rental-orders/${orderId}/timeline`)).body.items as { actorName?: string }[];
    expect(staff.some((i) => i.actorName === 'Nguyễn Văn')).toBe(true);
    expect((await api(rom).get(`/vehicles/${vehicleId}/timeline`)).body.items.length).toBeGreaterThan(0);

    const report = (await api(rom).get(`/reports/operations?compareTo=previous&from=${encodeURIComponent(new Date(Date.now() - 86400_000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 86400_000).toISOString())}`)).body;
    expect(report.kpis.orders.value).toBe(1);
    const [snapshot] = await ownerQuery<{ amount: number }>('SELECT rental_amount::int AS amount FROM price_snapshot WHERE rental_order_id=$1', [orderId]);
    expect(report.kpis.revenue.value).toBe(snapshot!.amount);
    const reviews = (await api(rom).get(`/reports/service-reviews?to=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`)).body;
    expect(reviews.current).toMatchObject({ count: 1, average: 4 });
    expect(reviews.recentComments[0].comments).toEqual({ overall: 'Xe sạch' });
    expect((await api(nvvh).get('/reports/operations')).status).toBe(403);
  });

  it('nhắc nợ ghi lưu vết, báo khách và ẩn khỏi hộp thư', async () => {
    const { orderId, rom } = await deliveredOrder();
    await ownerQuery(`UPDATE deposit SET status='DEBT', debt_amount=300000, deducted_amount=held_amount, holdback_until=now() - interval '1 day' WHERE rental_order_id=$1`, [orderId]);
    const [{ id }] = await ownerQuery<{ id: string }>('SELECT id FROM deposit WHERE rental_order_id=$1', [orderId]) as [{ id: string }];
    expect((await api(rom).get('/decision-inbox')).body.meta.countsByType).toMatchObject({ OVERDUE_DEBT: 1 });
    const deposit = await api(rom).get('/deposits/' + id);
    const reminded = await api(rom).post(`/deposits/${id}/reminders`, deposit.body.version, { note: 'Đã gọi' });
    expect(reminded.body.reminders).toMatchObject([{ byName: 'Phạm Long', note: 'Đã gọi' }]);
    expect((await api(rom).get('/decision-inbox')).body.items).toEqual([]);
    expect(await ownerQuery(`SELECT count(*)::int AS n FROM notification WHERE notif_type='DEBT_REMINDER'`)).toEqual([{ n: 1 }]);
  });

  it('luồng sự kiện đẩy thông báo của đúng người', async () => {
    const q1 = await branch('Chi nhánh Quận 1');
    const rom = await bearer(t, 'rom1');
    await openShift(rom, q1, 'nvvh-q1');
    const kh = await bearer(t, 'kh1');
    await t.app.listen(0);
    const { port } = t.app.getHttpServer().address() as AddressInfo;
    const abort = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/events/stream`, { headers: { Authorization: kh }, signal: abort.signal });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    for (const who of ['kh2', 'kh1']) {
      await ownerQuery(`INSERT INTO notification (recipient_account_id, notif_type, channel, content, sent_at) VALUES ($1, 'TEST', 'IN_APP', 'x', now())`, [await customerId(who)]);
    }
    const [own] = await ownerQuery<{ id: string }>('SELECT id FROM notification WHERE recipient_account_id=$1', [await customerId('kh1')]);
    let received = '';
    while (!received.includes('notification.created')) received += new TextDecoder().decode((await reader.read()).value);
    abort.abort();
    expect(received).toContain(`data: {"id":"${own!.id}"}`);
    expect(received.match(/event: notification\.created/g)).toHaveLength(1);
    expect((await t.http().get('/api/v1/events/stream')).status).toBe(401);
  });
});
