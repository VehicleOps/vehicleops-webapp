import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { inspectionApi } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { at, bodyFor, customerId, rentalApi } from './rental-fixtures';

let t: Started;
const { api } = inspectionApi(() => t);
const { setup, book } = rentalApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });
afterAll(async () => { await t.app.close(); });

async function world() {
  const s = await setup();
  const vehicleId = await s.car(s.vios, s.q1);
  return { ...s, vehicleId, nvvh: await bearer(t, 'nvvh-q1'), kh: await bearer(t, 'kh1') };
}

describe('Việc hôm nay, Hộp thư, Thông báo', () => {
  it('T-72: xe máy chạm 3.000 km, chỉ xe sẵn sàng mới mở được lệnh ngay', async () => {
    const { rom, vehicleId, vios } = await world();
    await ownerQuery("UPDATE vehicle_model SET vehicle_type='MOTORCYCLE', seating_capacity=2, engine_cc=125 WHERE id=$1", [vios]);
    for (const status of ['RESERVED', 'CLEANING']) {
      await ownerQuery('UPDATE vehicle SET status=$2, odometer=3000 WHERE id=$1', [vehicleId, status]);
      expect((await api(rom).get('/vehicles/' + vehicleId)).body.maintenanceDue).toBe(true);
      const refused = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Bảo dưỡng định kỳ' });
      expect(refused.body.code).toBe('INVALID_TRANSITION');
      expect(await ownerQuery('SELECT status FROM vehicle WHERE id=$1', [vehicleId])).toEqual([{ status }]);
    }
    await ownerQuery("UPDATE vehicle SET status='AVAILABLE' WHERE id=$1", [vehicleId]);
    const result = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Bảo dưỡng định kỳ' });
    expect(result.body.vehicleStatus).toBe('MAINTENANCE');
    expect((await api(rom).get('/vehicles/' + vehicleId)).body.maintenanceDue).toBe(false);
  });

  it('Cờ định kỳ theo km đồng nhất giữa xe, hộp thư và C5 đến khi ROM hẹn ngày', async () => {
    const { rom, nvvh, vehicleId, q3 } = await world();
    const path = '/vehicles/' + vehicleId;
    await ownerQuery('UPDATE vehicle SET odometer=4999 WHERE id=$1', [vehicleId]);
    expect((await api(rom).get(path)).body.maintenanceDue).toBe(false);
    await ownerQuery('UPDATE vehicle SET odometer=5000 WHERE id=$1', [vehicleId]);
    expect((await api(rom).get(path)).body.maintenanceDue).toBe(true);
    expect((await api(nvvh).get(path + '/readiness-checks')).body).toMatchObject({ C5: false, detail: { maintenanceDue: true } });
    const inbox = '/decision-inbox?type=MAINTENANCE_FLAG';
    expect((await api(rom).get(inbox)).body.items).toMatchObject([{ entityId: vehicleId, flagKind: 'DUE' }]);
    expect((await api(rom).get(inbox + '&branchId=' + q3)).body.items).toEqual([]);
    expect((await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Bảo dưỡng định kỳ', scheduledStartAt: at(5) })).status).toBe(201);
    expect((await api(rom).get(inbox)).body.items).toEqual([]);
    expect((await api(nvvh).get(path + '/readiness-checks')).body.C5).toBe(true);
  });

  it('Việc hôm nay chỉ có việc của chi nhánh, lệnh hẹn chưa tới giờ không hiện', async () => {
    const { rom, nvvh, kh, vehicleId, vios, q1, car } = await world();
    const orderId = await book(kh, bodyFor(vios, q1, { pickupAt: new Date(Date.now() + 60_000).toISOString(), returnAt: at(2) }));
    const spare = await car(vios, q1);
    const later = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
    expect((await api(rom).post('/maintenance-orders', undefined, { vehicleId: spare, reason: 'Thay nhớt', scheduledStartAt: later })).status).toBe(201);
    const third = await car(vios, q1);
    const now = await api(rom).post('/maintenance-orders', undefined, { vehicleId: third, reason: 'Thay phanh' });
    const reported = await t.http().post('/api/v1/incidents').set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ vehicleId, type: 'DAMAGE', description: 'Xước cản trước' });
    expect(reported.status).toBe(201);

    const queue = (await api(nvvh).get('/work-queue')).body;
    expect(queue.pickups.map((p: { rentalOrderId: string }) => p.rentalOrderId)).toEqual([orderId]);
    expect(queue.pickups[0]).toMatchObject({ customerName: 'Lê Thảo', modelName: 'Toyota Vios' });
    expect(queue.incidentsToVerify).toMatchObject([{ incidentId: reported.body.id, reportedByName: 'Nguyễn Văn', description: 'Xước cản trước' }]);
    expect(queue.maintenanceOrders).toMatchObject([{ maintenanceOrderId: now.body.id, assignedToMe: false, vehicleId: third }]);
    expect([queue.returns, queue.overdue, queue.refunds, queue.settlements, queue.incidentActions]).toEqual([[], [], [], [], []]);
    expect((await api(await bearer(t, 'nvvh-q3')).get('/work-queue')).body).toMatchObject({ pickups: [], incidentsToVerify: [], maintenanceOrders: [] });
    expect((await api(rom).get('/work-queue')).status).toBe(403);
  });

  it('Hộp thư: đơn chờ duyệt và lệnh chạm ngưỡng, lọc theo loại và chi nhánh', async () => {
    const { rom, nvvh, vehicleId, q1, q3 } = await world();
    await ownerQuery(`INSERT INTO rental_order (customer_id, model_id, vehicle_id, pickup_branch_id, return_branch_id, channel, status, pickup_at, return_at)
      SELECT $2, v.model_id, v.id, v.managing_branch_id, v.managing_branch_id, 'ONLINE', 'PENDING_APPROVAL', now() + interval '5 days', now() + interval '6 days' FROM vehicle v WHERE v.id=$1`, [vehicleId, await customerId('kh2')]);
    await ownerQuery(`INSERT INTO maintenance_order (vehicle_id, created_by_staff_id, reason, mode, status, opened_at) SELECT $1, $2, 'Sửa phanh', 'INTERNAL', 'OPEN', now() - interval '2 hours'`, [vehicleId, await customerId('nvvh-q1')]);
    for (let i = 0; i < 2; i += 1) {
      await ownerQuery(`INSERT INTO maintenance_order (vehicle_id, created_by_staff_id, previous_order_id, reason, mode, status, opened_at)
        SELECT vehicle_id, created_by_staff_id, id, reason, mode, 'OPEN', opened_at + interval '1 minute' FROM maintenance_order WHERE vehicle_id=$1 ORDER BY opened_at DESC LIMIT 1`, [vehicleId]);
    }
    const inbox = (await api(rom).get('/decision-inbox')).body;
    expect(inbox.meta).toMatchObject({ totalPending: 2, countsByType: { PENDING_APPROVAL: 1, MAINTENANCE_FLAG: 1 } });
    expect(inbox.items.map((i: { type: string }) => i.type).sort()).toEqual(['MAINTENANCE_FLAG', 'PENDING_APPROVAL']);
    expect(inbox.items.find((i: { type: string }) => i.type === 'MAINTENANCE_FLAG')).toMatchObject({ flagKind: 'CONSECUTIVE', branchId: q1 });
    const filtered = (await api(rom).get('/decision-inbox?type=PENDING_APPROVAL')).body;
    expect([filtered.items.length, filtered.meta.totalPending]).toEqual([1, 2]);
    expect((await api(rom).get('/decision-inbox?branchId=' + q3)).body.items).toEqual([]);
    expect((await api(rom).get('/decision-inbox?type=SHIFT_HANDOVER')).status).toBe(400);
    expect((await api(nvvh).get('/decision-inbox')).status).toBe(403);
  });

  it('Thông báo: chỉ của mình, đánh dấu đọc và chưa đọc', async () => {
    const { kh } = await world();
    const id = await customerId('kh1');
    for (const content of ['Tin một', 'Tin hai']) {
      await ownerQuery(`INSERT INTO notification (recipient_account_id, notif_type, channel, content, sent_at) VALUES ($1, 'TEST', 'IN_APP', $2, now())`, [id, content]);
    }
    const list = (await api(kh).get('/notifications')).body;
    expect(list.meta).toMatchObject({ total: 2, unreadCount: 2 });
    const first = list.items[0].id as string;
    expect((await api(kh).post(`/notifications/${first}/read`)).body.read).toBe(true);
    expect((await api(kh).get('/notifications')).body.meta.unreadCount).toBe(1);
    expect((await api(kh).post(`/notifications/${first}/unread`)).body.read).toBe(false);
    const other = await bearer(t, 'kh2');
    expect((await api(other).post(`/notifications/${first}/read`)).status).toBe(404);
    expect((await api(other).get('/notifications')).body.items).toEqual([]);
    expect((await api(kh).post('/notifications/read-all')).body).toEqual({ unreadCount: 0 });
  });
});
