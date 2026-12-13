import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FilesService } from '../src/modules/files/files.service';
import { OrderCommandsService } from '../src/modules/rental/order-commands.service';
import { GROUPS, inspectionApi, section } from './handover-fixtures';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { at, bodyFor, customerId, rentalApi } from './rental-fixtures';

let t: Started;
const { setup, book } = rentalApi(() => t);
const { api, upload: photo, fill } = inspectionApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { await resetData(t); });
afterAll(async () => { await t.app.close(); });

// Đơn nhận xe sau một giờ (trong khoảng đệm 120 phút).
async function soonOrder() {
  const { q1, vios, car } = await setup();
  const vehicleId = await car(vios, q1);
  const kh = await bearer(t, 'kh1');
  const orderId = await book(kh, bodyFor(vios, q1, { pickupAt: new Date(Date.now() + 3600_000).toISOString(), returnAt: at(2) }));
  const nvvh = await bearer(t, 'nvvh-q1');
  return { orderId, vehicleId, kh, nvvh };
}

const prepare = () => t.app.get(OrderCommandsService).prepareVehicles();

describe('lập biên bản bàn giao', () => {
  it('V02 giữ xe trong khoảng đệm; K01 chỉ khi xe đã giữ, gửi lại cùng mã không tạo thêm', async () => {
    const { orderId, vehicleId, nvvh } = await soonOrder();
    const id = randomUUID();
    const open = (as: string, inspectionId = id) => api(as).put(`/inspections/${inspectionId}`, { rentalOrderId: orderId, type: 'PICKUP' });

    expect((await open(nvvh)).status).toBe(409);
    expect(await prepare()).toBe(1);
    expect(await prepare()).toBe(0);
    expect(await ownerQuery('SELECT status FROM vehicle WHERE id = $1', [vehicleId])).toEqual([{ status: 'RESERVED' }]);

    expect((await open(await bearer(t, 'nvvh-q3'))).status).toBe(403);
    const created = await open(nvvh);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id, status: 'IN_PROGRESS', version: 1, groups: [], allowedActions: ['submit', 'void'] });
    expect((await open(nvvh)).status).toBe(200);
    const second = await open(nvvh, randomUUID());
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('INSPECTION_ALREADY_EXISTS');
    expect((await api(nvvh).get(`/rental-orders/${orderId}`)).body.pickupInspectionId).toBe(id);
  });

  it('K02 đủ sáu nhóm và ảnh thật; K03, báo quản lý, gửi lại; khách xem được sau khi ghi nhận', async () => {
    const { orderId, kh, nvvh } = await soonOrder();
    await prepare();
    const id = randomUUID();
    await api(nvvh).put(`/inspections/${id}`, { rentalOrderId: orderId, type: 'PICKUP' });
    expect((await api(kh).get(`/inspections/${id}`)).status).toBe(403);

    const unknown = await api(nvvh).put(`/inspections/${id}/sections/ODO`, section('ODO', [randomUUID()]));
    expect(unknown.body.errors).toEqual([{ field: 'photoFileIds', code: 'UNKNOWN_FILE' }]);
    expect((await api(nvvh).put(`/inspections/${id}/sections/KHAC`, section('ODO'))).status).toBe(400);
    const colleague = await api(await bearer(t, 'nvvh-q1b')).put(`/inspections/${id}/sections/ODO`, section('ODO'));
    expect(colleague.status).toBe(403);

    const one = await api(nvvh).put(`/inspections/${id}/sections/ODO`, section('ODO'));
    const incomplete = await api(nvvh).post(`/inspections/${id}/submit`, one.body.version);
    expect(incomplete.status).toBe(422);
    expect(incomplete.body.errors.map((e: { target: string }) => e.target)).toEqual(GROUPS);

    const { photos } = await fill(nvvh, id);
    const damaged = { items: [{ code: 'VO', condition: 'DAMAGED' }] };
    const noNote = await api(nvvh).put(`/inspections/${id}/sections/NGOAI_THAT`, section('NGOAI_THAT', photos.slice(1), damaged));
    expect((await api(nvvh).post(`/inspections/${id}/submit`, noNote.body.version)).body.errors).toEqual([{ code: 'INSPECTION_INCOMPLETE', target: 'NGOAI_THAT' }]);

    const later = await photo(nvvh, 'INSPECTION_PHOTO', null);
    const wrong = await photo(nvvh, 'INSPECTION_PHOTO', Buffer.from('not-jp'));
    const write = (ids: string[]) => api(nvvh).put(`/inspections/${id}/sections/AN_TOAN`, section('AN_TOAN', ids, { items: [{ code: 'PHANH', condition: 'OK' }] }));
    const missing = await api(nvvh).post(`/inspections/${id}/submit`, (await write([later])).body.version);
    expect(missing.body.errors).toEqual([{ code: 'FILE_NOT_UPLOADED', target: later }]);
    const mismatch = await api(nvvh).post(`/inspections/${id}/submit`, (await write([wrong])).body.version);
    expect(mismatch.body.errors).toEqual([{ code: 'FILE_TYPE_MISMATCH', target: wrong }]);

    await api(nvvh).put(`/inspections/${id}/sections/NGOAI_THAT`, section('NGOAI_THAT', photos.slice(1), { items: [{ code: 'VO', condition: 'DAMAGED', note: 'Trầy cản sau' }] }));
    const fixed = await write([]);
    // Ảnh đã gắn vào biên bản không bị tác vụ dọn tệp tải dở xóa; ảnh bị thay ra thì bị dọn.
    await ownerQuery(`UPDATE stored_file SET created_at = now() - interval '2 days'`);
    expect(await t.app.get(FilesService).removeStale()).toBe(2);
    expect((await api(nvvh).post(`/inspections/${id}/submit`)).status).toBe(428);
    const recorded = await api(nvvh).post(`/inspections/${id}/submit`, fixed.body.version);
    expect(recorded.body).toMatchObject({ status: 'RECORDED', allowedActions: ['confirm', 'dispute', 'void'], groups: GROUPS });
    expect(recorded.body.sections.NGOAI_THAT.items).toEqual([{ code: 'VO', condition: 'DAMAGED', note: 'Trầy cản sau' }]);
    expect((await write([])).status).toBe(409);
    expect((await api(kh).get(`/inspections/${id}`)).status).toBe(200);
    expect((await api(kh).get(`/files/${photos[0]}`)).status).toBe(200);
    expect((await api(await bearer(t, 'kh2')).get(`/files/${photos[0]}`)).status).toBe(403);

    const disputed = await api(nvvh).post(`/inspections/${id}/dispute`, recorded.body.version, { reason: 'Vết trầy đã có từ trước' });
    expect(disputed.body).toMatchObject({ status: 'IN_PROGRESS', escalated: false, objection: { reason: 'Vết trầy đã có từ trước' }, allowedActions: ['submit', 'void', 'escalate'] });
    expect((await api(kh).get(`/files/${photos[0]}`)).status).toBe(403);
    const escalated = await api(nvvh).post(`/inspections/${id}/escalate`, disputed.body.version);
    // Báo quản lý chốt lại nội dung (K02) để K07 đi từ RECORDED; khách không phản đối lại được khi đang chờ ROM.
    expect(escalated.body).toMatchObject({ status: 'RECORDED', escalated: true, objection: { reason: 'Vết trầy đã có từ trước' }, allowedActions: ['confirm', 'void'] });
    expect((await api(nvvh).post(`/inspections/${id}/dispute`, escalated.body.version, { reason: 'Lại không đồng ý' })).status).toBe(409);
    expect((await api(nvvh).post(`/inspections/${id}/void`, disputed.body.version, { reason: 'Lập nhầm' })).status).toBe(412);
    const voided = await api(nvvh).post(`/inspections/${id}/void`, escalated.body.version, { reason: 'Lập nhầm' });
    expect(voided.body).toMatchObject({ status: 'VOIDED', voidReason: 'Lập nhầm', allowedActions: [] });
    expect((await api(nvvh).put(`/inspections/${randomUUID()}`, { rentalOrderId: orderId, type: 'PICKUP' })).status).toBe(201);
  });

  it('hủy đơn hủy luôn biên bản đang mở (K06) và trả xe', async () => {
    const { orderId, vehicleId, nvvh } = await soonOrder();
    await prepare();
    const id = randomUUID();
    await api(nvvh).put(`/inspections/${id}`, { rentalOrderId: orderId, type: 'PICKUP' });
    const version = (await api(nvvh).get(`/rental-orders/${orderId}`)).body.version as number;
    expect((await api(nvvh).post(`/rental-orders/${orderId}/cancel`, version, { reason: 'Giấy tờ không đạt' })).status).toBe(200);
    expect((await api(nvvh).get(`/inspections/${id}`)).body).toMatchObject({ status: 'VOIDED', voidReason: 'Giấy tờ không đạt' });
    expect(await ownerQuery('SELECT status FROM vehicle WHERE id = $1', [vehicleId])).toEqual([{ status: 'AVAILABLE' }]);
  });

  it('biên bản nhận lại: số km không nhỏ hơn lúc bàn giao', async () => {
    const { orderId, nvvh } = await soonOrder();
    await prepare();
    const pickup = randomUUID();
    await api(nvvh).put(`/inspections/${pickup}`, { rentalOrderId: orderId, type: 'PICKUP' });
    await api(nvvh).put(`/inspections/${pickup}/sections/ODO`, section('ODO'));
    const id = randomUUID();
    const open = () => api(nvvh).put(`/inspections/${id}`, { rentalOrderId: orderId, type: 'RETURN' });
    expect((await open()).status).toBe(409);
    // Lệnh nhận xe chưa có: đặt thẳng trạng thái đơn.
    await ownerQuery(`UPDATE rental_order SET status = 'RETURNED' WHERE id = $1 AND customer_id = $2`, [orderId, await customerId('kh1')]);
    expect((await open()).status).toBe(201);
    const low = await api(nvvh).put(`/inspections/${id}/sections/ODO`, section('ODO', [], { odo: 999 }));
    expect(low.body.errors).toEqual([{ code: 'ODOMETER_BELOW_PICKUP', target: 'odo' }]);
  });
});
