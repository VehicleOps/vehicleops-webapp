import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FilesService } from '../src/modules/files/files.service';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { bodyFor, rentalApi } from './rental-fixtures';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { t.clock.reset(); await resetData(t); });

const { setup, book } = rentalApi(() => t);
const get = (auth: string, path: string) => t.http().get(`/api/v1${path}`).set('Authorization', auth);

describe('POST /uploads', () => {
  const upload = (auth: string, body: object) => t.http().post('/api/v1/uploads').set('Authorization', auth).send(body);
  const photo = { purpose: 'INCIDENT_PHOTO', contentType: 'image/jpeg', sizeBytes: 1000 };

  it('trả URL ký sẵn, tạo dòng chờ tải; chỉ người tải xem được', async () => {
    const kh = await bearer(t, 'kh1');
    const res = await upload(kh, photo);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/jpeg' } });
    expect(res.body.uploadUrl).toContain(`INCIDENT_PHOTO/`);
    expect(await ownerQuery(`SELECT status, size_bytes::int AS size, checksum FROM stored_file WHERE id = $1`, [res.body.fileId])).toEqual([{ status: 'PENDING_UPLOAD', size: 1000, checksum: null }]);
    expect((await get(kh, `/files/${res.body.fileId as string}`)).body.downloadUrl).toBeTruthy();
    expect((await get(await bearer(t, 'kh2'), `/files/${res.body.fileId as string}`)).status).toBe(403);
  });

  it('kiểm loại, cỡ, mục đích theo vai trò', async () => {
    const kh = await bearer(t, 'kh1');
    const nvvh = await bearer(t, 'nvvh-q1');
    expect((await upload(kh, { ...photo, contentType: 'text/html' })).status).toBe(400);
    expect((await upload(kh, { ...photo, sizeBytes: 11 * 1024 * 1024 })).status).toBe(400);
    expect((await upload(kh, { ...photo, purpose: 'CONTRACT' })).status).toBe(400);
    expect((await upload(kh, { ...photo, purpose: 'IDENTITY_DOCUMENT' })).status).toBe(403);
    expect((await upload(nvvh, { ...photo, purpose: 'IDENTITY_DOCUMENT' })).status).toBe(201);
    expect((await upload(await bearer(t, 'rom1'), photo)).status).toBe(403);
  });

  it('tệp tải dở quá 24 giờ được dọn', async () => {
    const kh = await bearer(t, 'kh1');
    const id = (await upload(kh, photo)).body.fileId as string;
    const files = t.app.get(FilesService);
    expect(await files.removeStale()).toBe(0);
    t.clock.advance(25 * 60);
    expect(await files.removeStale()).toBe(1);
    expect((await get(await bearer(t, 'kh1'), `/files/${id}`)).status).toBe(404);
  });
});

describe('hợp đồng thuê', () => {
  async function order() {
    const s = await setup();
    await s.car(s.vios, s.q1);
    const kh = await bearer(t, 'kh1');
    return { kh, id: await book(kh, bodyFor(s.vios, s.q1)) };
  }
  const accept = (auth: string, id: string, ifMatch: string, body: object = {}) =>
    t.http().post(`/api/v1/rental-orders/${id}/contract/accept`).set('Authorization', auth).set('If-Match', ifMatch).send(body);

  it('xem rồi xác nhận: lưu bản đã ký kèm băm nội dung; xác nhận lại 409', async () => {
    const { kh, id } = await order();
    const draft = (await get(kh, `/rental-orders/${id}/contract`)).body;
    expect(draft).toMatchObject({ accepted: false, fileId: null, termsVersion: '1' });
    expect(draft.sections.join('\n')).toContain('1.600.000 đ');
    expect((await accept(kh, id, '"v1"', { termsVersion: '9' })).body.errors).toEqual([{ code: 'TERMS_VERSION_OUTDATED', target: 'termsVersion' }]);
    expect((await accept(await bearer(t, 'kh2'), id, '"v1"')).status).toBe(403);
    const res = await accept(kh, id, '"v1"', { termsVersion: draft.termsVersion });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ contractAccepted: true, version: 2, allowedActions: ['cancel'] });
    expect((await accept(kh, id, '"v2"')).status).toBe(409);

    const signed = (await get(kh, `/rental-orders/${id}/contract`)).body;
    expect(signed).toMatchObject({ accepted: true, sections: draft.sections });
    const [row] = await ownerQuery<{ hash: string; status: string; checksum: string }>(
      `SELECT c.content_hash AS hash, f.status, f.checksum FROM rental_contract c JOIN stored_file f ON f.object_key = c.object_key WHERE c.rental_order_id = $1`, [id]);
    expect(row).toEqual({ hash: createHash('sha256').update(signed.sections.join('\n\n')).digest('hex'), status: 'ATTACHED', checksum: row!.hash });
    expect((await get(kh, `/files/${signed.fileId as string}`)).status).toBe(200);
    expect((await get(await bearer(t, 'nvvh-q1'), `/files/${signed.fileId as string}`)).status).toBe(200);
    expect((await get(await bearer(t, 'nvvh-q3'), `/files/${signed.fileId as string}`)).status).toBe(403);
  });

  it('NVVH xác nhận cùng khách tại quầy', async () => {
    const { id } = await order();
    const res = await accept(await bearer(t, 'nvvh-q1'), id, '"v1"');
    expect(res.status).toBe(200);
    expect(res.body.contractAccepted).toBe(true);
  });
});
