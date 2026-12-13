import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { inspectionApi } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { MaintenanceService } from '../src/modules/maintenance/maintenance.service';
import { at, bodyFor, customerId, rentalApi } from './rental-fixtures';

let t: Started;
const { api, upload } = inspectionApi(() => t);
const { setup, book, setParameter } = rentalApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });
afterAll(async () => { await t.app.close(); });

async function world() {
  const s = await setup();
  const vehicleId = await s.car(s.vios, s.q1);
  return { ...s, vehicleId, nvvh: await bearer(t, 'nvvh-q1'), staffId: await customerId('nvvh-q1') };
}
const vnDate = (days: number) => new Date(Date.now() + days * 86400_000 + 7 * 3600_000).toISOString().slice(0, 10);
const holds = (vehicleId: string) => ownerQuery<{ start_at: Date; end_at: Date; is_active: boolean }>(
  'SELECT start_at, end_at, is_active FROM vehicle_schedule_hold WHERE vehicle_id=$1 AND maintenance_order_id IS NOT NULL ORDER BY start_at', [vehicleId]);
const vehicleStatus = async (id: string) => (await ownerQuery<{ status: string }>('SELECT status FROM vehicle WHERE id=$1', [id]))[0]!.status;

describe('lệnh bảo dưỡng (M01 đến M06)', () => {
  it('T-70, T-71: mốc km là lúc đưa vào khai thác, chỉ lệnh định kỳ đặt lại', async () => {
    const { rom, nvvh, vios, q1 } = await world();
    await setParameter('L', 5); // ba lệnh liên tiếp trong ca này không phải điều đang kiểm
    // Xe nhập với 40.000 km, chưa có lệnh định kỳ.
    const added = await api(rom).post('/vehicles', undefined, { modelId: vios, branchId: q1, plate: '51A-400.00', vin: 'RLHPC0420NY400000', odo: 40000 });
    const vehicleId = added.body.id as string;
    for (const docType of ['REGISTRATION', 'TECHNICAL_INSPECTION', 'LIABILITY_INSURANCE']) {
      await api(rom).post(`/vehicles/${vehicleId}/documents`, undefined, { docType, docNumber: 'x', validUntil: '2030-01-01' });
    }
    const path = '/vehicles/' + vehicleId;
    const imported = (await api(rom).get(path)).body.version as number;
    expect((await api(rom).post(path + '/activate', imported)).status).toBe(200);
    const due = async () => (await api(rom).get(path)).body.maintenanceDue as boolean;
    const finish = async (orderId: string, odo: number) => {
      const order = '/maintenance-orders/' + orderId;
      const current = (await api(nvvh).get(order)).body.version as number;
      const assigned = await api(rom).post(order + '/assign', current, { assigneeId: await customerId('nvvh-q1') });
      const started = await api(nvvh).post(order + '/start', assigned.body.version as number);
      expect([assigned.status, assigned.body.errors ?? assigned.body.detail, started.status]).toEqual([200, undefined, 200]);
      expect((await api(nvvh).post(order + '/complete', started.body.version, { result: 'Đã xong', odo })).status).toBe(200);
    };
    await ownerQuery('UPDATE vehicle SET odometer=44999 WHERE id=$1', [vehicleId]);
    expect(await due()).toBe(false);
    await ownerQuery("UPDATE vehicle SET odometer=45000, status='RETURNED_INSPECTING' WHERE id=$1", [vehicleId]);
    expect(await due()).toBe(true);

    const version = (await api(nvvh).get(path)).body.version as number;
    const repair = await api(nvvh).post(path + '/send-to-maintenance', version, { reason: 'Hỏng phanh' });
    await finish(repair.body.maintenanceOrderId as string, 45000);
    expect(await due()).toBe(true);

    const cleaned = (await api(nvvh).get(path)).body.version as number;
    const checked = await api(nvvh).post(path + '/readiness-checks', cleaned, { confirmed: true, energyLevel: 90, checks: { C1: false, C2: true, C3: true, C4: true, C5: false, C6: true } });
    expect(checked.body.errors ?? checked.body.result).toBe('FAILED_MAINTENANCE');
    await finish(checked.body.maintenanceOrderId as string, 45000);
    expect(await due()).toBe(true);

    await ownerQuery("UPDATE vehicle SET status='AVAILABLE' WHERE id=$1", [vehicleId]);
    const periodic = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Bảo dưỡng định kỳ' });
    await finish(periodic.body.id as string, 45000);
    expect(await due()).toBe(false);
  });

  it('lệnh định kỳ: phân quyền, một lệnh mở mỗi xe, gửi garage từ lệnh mới và nhận lại', async () => {
    const { rom, nvvh, vehicleId, staffId, q1 } = await world();
    const body = { vehicleId, reason: 'Bảo dưỡng định kỳ' };
    expect((await api(nvvh).post('/maintenance-orders', undefined, body)).status).toBe(403);
    expect((await api(rom).post('/maintenance-orders', undefined, { ...body, assigneeId: await customerId('nvvh-q3') })).body.errors)
      .toEqual([{ code: 'NOT_ELIGIBLE', field: 'assigneeId' }]);
    expect(await vehicleStatus(vehicleId)).toBe('AVAILABLE');

    const created = await api(rom).post('/maintenance-orders', undefined, { ...body, assigneeId: staffId });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: 'OPEN', source: 'MANUAL', incidentId: null, assigneeId: staffId, vehicleStatus: 'MAINTENANCE', allowedActions: ['assign', 'cancel'] });
    const path = '/maintenance-orders/' + (created.body.id as string);
    expect((await api(rom).post('/maintenance-orders', undefined, body)).body.code).toBe('MAINTENANCE_ALREADY_OPEN');

    const other = await bearer(t, 'nvvh-q3');
    expect((await api(other).get(path)).status).toBe(403);
    expect((await api(other).get('/maintenance-orders')).body.items).toEqual([]);
    expect((await api(nvvh).get('/maintenance-orders?status=OPEN&assigneeId=' + staffId)).body.meta.total).toBe(1);

    const assignable = (await api(rom).get(`/assignable-users?role=NVVH&branchId=${q1}`)).body;
    expect(assignable.items.map((u: { staffCode: string }) => u.staffCode).sort()).toEqual(['NV-0004', 'NV-0005']);
    expect((await api(other).get(`/assignable-users?role=NVVH&branchId=${q1}`)).status).toBe(403);

    const version = created.body.version as number;
    expect((await api(nvvh).post(path + '/complete', version, { result: 'Chưa làm' })).status).toBe(409);
    expect((await api(nvvh).post(path + '/send-to-garage', version, { garageName: 'Garage Hòa Bình', garageContact: '0901234567' })).body.errors)
      .toEqual([{ code: 'HANDOVER_REPORT_REQUIRED', target: 'handoverPhotoFileIds' }]);
    expect((await api(nvvh).post(path + '/send-to-garage', version, { garageName: 'Garage Hòa Bình', handoverPhotoFileIds: [await upload(nvvh)] })).body.errors)
      .toEqual([{ code: 'REQUIRED', field: 'garageContact' }]);
    const gone = await api(nvvh).post(path + '/send-to-garage', version, { garageName: 'Garage Hòa Bình', garageContact: '0901234567', handoverPhotoFileIds: [await upload(nvvh)] });
    expect(gone.body).toMatchObject({ status: 'AT_GARAGE', garageName: 'Garage Hòa Bình', garageContact: '0901234567' });

    expect((await api(nvvh).post(path + '/complete', gone.body.version, { result: 'Đã thay dầu', receiptPhotoFileIds: [await upload(nvvh)] })).body.errors)
      .toEqual([{ code: 'REQUIRED', field: 'odo' }]);
    expect((await api(nvvh).post(path + '/complete', gone.body.version, { result: 'Đã thay dầu', odo: 500 })).body.errors)
      .toEqual([{ code: 'HANDOVER_REPORT_REQUIRED', target: 'receiptPhotoFileIds' }]);
    const done = await api(nvvh).post(path + '/complete', gone.body.version, { result: 'Đã thay dầu', actualCost: 350000, odo: 500, receiptPhotoFileIds: [await upload(nvvh)] });
    expect(done.body).toMatchObject({ status: 'COMPLETED', actualCost: 350000, odo: 500, vehicleStatus: 'CLEANING', allowedActions: [] });
    expect(await ownerQuery('SELECT direction FROM garage_handover ORDER BY direction')).toEqual([{ direction: 'HANDOVER' }, { direction: 'RECEIVE' }]);
    expect(await ownerQuery('SELECT odometer FROM vehicle WHERE id=$1', [vehicleId])).toEqual([{ odometer: 500 }]);
    await ownerQuery('UPDATE vehicle SET odometer=5499 WHERE id=$1', [vehicleId]);
    expect((await api(rom).get('/vehicles/' + vehicleId)).body.maintenanceDue).toBe(false);
    await ownerQuery('UPDATE vehicle SET odometer=5500 WHERE id=$1', [vehicleId]);
    expect((await api(rom).get('/vehicles/' + vehicleId)).body.maintenanceDue).toBe(true);
    expect(await ownerQuery(`SELECT payload->>'transition' AS code FROM audit_event WHERE entity_type='MaintenanceOrder' AND payload ? 'transition' ORDER BY entity_version`))
      .toEqual([{ code: 'M01' }, { code: 'M03' }, { code: 'M06' }]);
  });

  it('M04: đang sửa nội bộ thì gửi garage cần quản lý của chi nhánh đồng ý', async () => {
    const { rom, nvvh, vehicleId, staffId } = await world();
    const created = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Thay má phanh', assigneeId: staffId });
    const path = '/maintenance-orders/' + (created.body.id as string);
    const started = await api(nvvh).post(path + '/start', created.body.version);
    expect(started.body.status).toBe('IN_PROGRESS');
    const send = async (romApprovedBy?: string) => api(nvvh).post(path + '/send-to-garage', started.body.version, { garageName: 'Garage Hòa Bình', garageContact: '0901234567', handoverPhotoFileIds: [await upload(nvvh)], ...(romApprovedBy && { romApprovedBy }) });
    const refused = [{ code: 'ROM_APPROVAL_REQUIRED', target: 'romApprovedBy' }];
    expect((await send()).body.errors).toEqual(refused);
    expect((await send(await customerId('gd-rom'))).body.errors).toEqual(refused);
    const approver = await customerId('rom1');
    expect((await send(approver)).body.status).toBe('AT_GARAGE');
    expect(await ownerQuery(`SELECT recipient_account_id::text AS id FROM notification WHERE notif_type='MAINTENANCE_GARAGE_APPROVAL'`)).toEqual([{ id: approver }]);
    expect(await ownerQuery(`SELECT payload->>'approvedBy' AS id FROM audit_event WHERE payload->>'transition'='M04'`)).toEqual([{ id: approver }]);
  });

  it('hẹn ngày: giữ lịch 24 giờ từ 00:00, tới giờ mới vào bảo dưỡng, chưa xong thì gia hạn', async () => {
    const { rom, vehicleId } = await world();
    const body = { vehicleId, reason: 'Bảo dưỡng định kỳ' };
    expect((await api(rom).post('/maintenance-orders', undefined, { ...body, scheduledStartAt: vnDate(-1) })).body.errors).toEqual([{ code: 'INVALID_VALUE', field: 'scheduledStartAt' }]);
    const created = await api(rom).post('/maintenance-orders', undefined, { ...body, scheduledStartAt: vnDate(3) });
    expect(created.body).toMatchObject({ status: 'OPEN', scheduledStartAt: new Date(`${vnDate(3)}T00:00:00+07:00`).toISOString(), vehicleStatus: 'AVAILABLE' });
    const start = new Date(`${vnDate(3)}T00:00:00+07:00`);
    expect(await holds(vehicleId)).toEqual([{ start_at: start, end_at: new Date(start.getTime() + 86400_000), is_active: true }]);
    expect((await api(rom).post('/maintenance-orders', undefined, body)).body.code).toBe('MAINTENANCE_ALREADY_OPEN');

    const service = t.app.get(MaintenanceService);
    await service.sweep();
    expect(await vehicleStatus(vehicleId)).toBe('AVAILABLE');
    expect(await service.openOrders(vehicleId)).toEqual([]);

    const toStart = Math.ceil((start.getTime() - Date.now()) / 60_000) + 5;
    t.clock.advance(toStart);
    await service.sweep();
    expect(await vehicleStatus(vehicleId)).toBe('MAINTENANCE');
    expect(await service.openOrders(vehicleId)).toEqual([created.body.id]);

    t.clock.advance(24 * 60);
    await service.sweep();
    const [hold] = await holds(vehicleId);
    expect(hold!.end_at.getTime()).toBeGreaterThan(start.getTime() + 47 * 3600_000);
  });

  it('hẹn ngày trùng lịch đơn trả 409 ở ô ngày; tối đa 30 ngày; làm sớm thì dời lịch giữ', async () => {
    const { rom, nvvh, vehicleId, staffId, q1, vios } = await world();
    await book(await bearer(t, 'kh1'), bodyFor(vios, q1));
    const clash = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Bảo dưỡng định kỳ', scheduledStartAt: vnDate(4) });
    expect([clash.status, clash.body.errors]).toEqual([409, [{ code: 'SCHEDULE_CONFLICT', field: 'scheduledStartAt' }]]);

    // T-68: đường dẫn hẹn ngày riêng đã bỏ (C-82).
    expect((await api(rom).post(`/vehicles/${vehicleId}/maintenance-deferral`, 1, { deferUntil: vnDate(10), reason: 'Chờ phụ tùng' })).status).toBe(404);
    const planned = (scheduledStartAt: string) => api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Chờ phụ tùng', scheduledStartAt });
    expect((await planned(vnDate(31))).status).toBe(400);
    const path = '/maintenance-orders/' + ((await planned(vnDate(10))).body.id as string);
    const assigned = await api(rom).post(path + '/assign', 1, { assigneeId: staffId });
    const started = await api(nvvh).post(path + '/start', assigned.body.version);
    expect(started.body).toMatchObject({ status: 'IN_PROGRESS', vehicleStatus: 'MAINTENANCE' });
    const [hold] = (await holds(vehicleId)).filter((h) => h.is_active);
    expect(hold!.start_at.getTime()).toBeLessThanOrEqual(Date.now());

    const done = await api(nvvh).post(path + '/complete', started.body.version, { result: 'Đã làm xong', odo: 100 });
    expect(done.status).toBe(200);
    const [trimmed] = (await holds(vehicleId)).filter((h) => h.is_active);
    expect(Math.round((trimmed!.end_at.getTime() - Date.now()) / 60_000)).toBeGreaterThanOrEqual(119);
    expect(Math.round((trimmed!.end_at.getTime() - Date.now()) / 60_000)).toBeLessThanOrEqual(121);
  });

  it('xe hỏng khi đang có lệnh hẹn: dùng lại lệnh đó và dời lịch giữ về hiện tại', async () => {
    const { rom, nvvh, vehicleId } = await world();
    const planned = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Bảo dưỡng định kỳ', scheduledStartAt: vnDate(7) });
    await ownerQuery(`UPDATE vehicle SET status='CLEANING' WHERE id=$1`, [vehicleId]);
    const version = (await api(nvvh).get('/vehicles/' + vehicleId)).body.version as number;
    const checked = await api(nvvh).post(`/vehicles/${vehicleId}/readiness-checks`, version,
      { confirmed: true, energyLevel: 80, checks: { C1: false, C2: true, C3: true, C4: true, C5: true, C6: true } });
    expect(checked.body).toMatchObject({ result: 'FAILED_MAINTENANCE', maintenanceOrderId: planned.body.id });
    const order = (await api(rom).get('/maintenance-orders/' + (planned.body.id as string))).body;
    expect(order.reason).toContain('C1');
    expect(new Date(order.scheduledStartAt as string).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('BR-S32: quay lại sửa liên tiếp không qua lượt thuê thì chờ quản lý quyết định; hủy lệnh M07, M08', async () => {
    const { rom, nvvh, vehicleId, staffId } = await world();
    const broken = async () => {
      await ownerQuery(`UPDATE vehicle SET status='CLEANING' WHERE id=$1`, [vehicleId]);
      const version = (await api(nvvh).get('/vehicles/' + vehicleId)).body.version as number;
      const res = await api(nvvh).post(`/vehicles/${vehicleId}/readiness-checks`, version,
        { confirmed: true, energyLevel: 80, checks: { C1: false, C2: true, C3: true, C4: true, C5: true, C6: true } });
      return '/maintenance-orders/' + (res.body.maintenanceOrderId as string);
    };
    for (let i = 0; i < 2; i += 1) {
      const path = await broken();
      const assigned = await api(rom).post(path + '/assign', 1, { assigneeId: staffId });
      const started = await api(nvvh).post(path + '/start', assigned.body.version);
      expect((await api(nvvh).post(path + '/complete', started.body.version, { result: 'Đã sửa', odo: 100 })).status).toBe(200);
      // BR-S32: xe đã sẵn sàng trở lại mà chưa ai thuê thì lần hỏng sau vẫn là lệnh liên tiếp.
      const current = (await api(nvvh).get('/vehicles/' + vehicleId)).body.version as number;
      const passed = await api(nvvh).post(`/vehicles/${vehicleId}/readiness-checks`, current,
        { confirmed: true, energyLevel: 80, checks: { C1: true, C2: true, C3: true, C4: true, C5: true, C6: true } });
      expect(passed.body).toMatchObject({ result: 'PASSED', vehicle: { status: 'AVAILABLE' } });
    }
    const path = await broken();
    expect((await api(rom).get(path)).body).toMatchObject({ consecutive: 3, needsRomAttention: true, allowedActions: ['assign', 'cancel', 'decision'] });
    const assigned = await api(rom).post(path + '/assign', 1, { assigneeId: staffId });
    expect((await api(nvvh).post(path + '/start', assigned.body.version)).body.errors).toEqual([{ code: 'CONSECUTIVE_DECISION_REQUIRED', target: 'maintenanceOrder' }]);
    const decided = await api(rom).post(path + '/decision', assigned.body.version, { decision: 'CONTINUE', reason: 'Tiếp tục theo dõi' });
    expect(decided.body.maintenanceOrder).toMatchObject({ needsRomAttention: false, romDecision: { decision: 'CONTINUE', byName: 'Phạm Long' } });
    const version = decided.body.maintenanceOrder.version as number;
    expect((await api(rom).post(path + '/decision', version, { decision: 'CONTINUE', reason: 'Lần nữa' })).status).toBe(409);

    const cancelled = await api(rom).post(path + '/cancel', version, { reason: 'Lập nhầm' });
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Lập nhầm', vehicleStatus: 'CLEANING' });
    expect((await holds(vehicleId)).filter((h) => h.is_active && h.end_at.getTime() > Date.now() + 3 * 3600_000)).toEqual([]);

    const again = await broken();
    const retired = await api(rom).post(again + '/cancel', 1, { reason: 'Hết giá trị sửa', retire: true });
    expect(retired.body).toMatchObject({ status: 'CANCELLED', vehicleStatus: 'RETIRED' });
  });

  it('T-64: xe hỏng khi còn đơn nhận sau 6 giờ thì giữ lịch tới giờ nhận và báo đổi xe', async () => {
    const { nvvh, vehicleId, q1, vios } = await world();
    const pickupAt = new Date(Date.now() + 6 * 3600_000).toISOString();
    await book(await bearer(t, 'kh1'), bodyFor(vios, q1, { pickupAt, returnAt: at(2) }));
    await ownerQuery(`UPDATE vehicle SET status='RETURNED_INSPECTING' WHERE id=$1`, [vehicleId]);
    const version = (await api(nvvh).get('/vehicles/' + vehicleId)).body.version as number;
    expect((await api(nvvh).post(`/vehicles/${vehicleId}/send-to-maintenance`, version, { reason: 'Phanh sau yếu' })).status).toBe(200);
    const [hold] = await holds(vehicleId);
    expect(hold!.end_at).toEqual(new Date(pickupAt));
    expect(await ownerQuery(`SELECT DISTINCT notif_type FROM notification WHERE notif_type='VEHICLE_SWAP_REQUIRED'`)).toHaveLength(1);
  });

  it('lệnh làm ngay không chen vào đơn trong 24 giờ tới', async () => {
    const { rom, vehicleId, q1, vios } = await world();
    await book(await bearer(t, 'kh1'), bodyFor(vios, q1, { pickupAt: new Date(Date.now() + 3600_000).toISOString(), returnAt: at(2) }));
    const res = await api(rom).post('/maintenance-orders', undefined, { vehicleId, reason: 'Bảo dưỡng định kỳ' });
    expect([res.status, res.body.code]).toEqual([409, 'SCHEDULE_CONFLICT']);
    expect(await vehicleStatus(vehicleId)).toBe('AVAILABLE');
  });
});
