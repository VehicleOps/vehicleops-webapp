import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilesService } from '../src/modules/files/files.service';
import { OrderCommandsService } from '../src/modules/rental/order-commands.service';
import { minimumAge, oldEnough } from '../src/modules/rental/renter-rules';
import { loadConfig } from '../src/platform/config';
import { Storage } from '../src/platform/storage';
import { vnDateOf } from '../src/platform/vn-date';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { at, bodyFor, customerId, rentalApi } from './rental-fixtures';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

let t: Started;
const { setup, book } = rentalApi(() => t);
beforeAll(async () => { t = await startApp(); });
beforeEach(async () => { await resetData(t); });
afterAll(async () => { await t.app.close(); });

const post = (auth: string, path: string, body: object) => t.http().post(`/api/v1${path}`).set('Authorization', auth).send(body);
const get = (auth: string, path: string) => t.http().get(`/api/v1${path}`).set('Authorization', auth);

async function photo(auth: string) {
  const fileId = (await post(auth, '/uploads', { purpose: 'IDENTITY_DOCUMENT', contentType: 'image/jpeg', sizeBytes: JPEG.length })).body.fileId as string;
  const [file] = await ownerQuery<{ object_key: string }>('SELECT object_key FROM stored_file WHERE id = $1', [fileId]);
  await t.app.get(Storage).put({ bucket: 'identity', key: file!.object_key }, JPEG, 'image/jpeg');
  return fileId;
}

// Ngày sinh để tại giờ nhận (sau 3 ngày) khách vừa đủ `years` tuổi, lệch `days` ngày.
function bornYearsAgo(years: number, days = 0): string {
  const pickup = vnDateOf(new Date(at(3)));
  const d = new Date(`${Number(pickup.slice(0, 4)) - years}${pickup.slice(4)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

type Vehicle = { vehicleType: string; engineCc: number; seatingCapacity: number };
const CAR: Vehicle = { vehicleType: 'CAR', engineCc: 1496, seatingCapacity: 5 };
const MOPED: Vehicle = { vehicleType: 'MOPED', engineCc: 50, seatingCapacity: 2 };
const A1: Vehicle = { vehicleType: 'MOTORCYCLE', engineCc: 110, seatingCapacity: 2 };
const A: Vehicle = { vehicleType: 'MOTORCYCLE', engineCc: 150, seatingCapacity: 2 };

// Đơn của kh1 cho một xe loại đã cho; hồ sơ khách chưa có ngày sinh.
async function orderFor(vehicle: Vehicle) {
  const { rom, q1, car } = await setup();
  const model = (await post(rom, '/vehicle-models', { brand: 'Honda', modelName: 'Thử', modelYear: 2024, energySource: 'GASOLINE', dailyRate: 150000, hourlyRate: 20000, depositAmount: 1000000, ...vehicle })).body.id as string;
  await car(model, q1);
  const orderId = await book(await bearer(t, 'kh1'), bodyFor(model, q1));
  const customer = await customerId('kh1');
  await ownerQuery('UPDATE account SET date_of_birth = NULL WHERE id = $1', [customer]);
  const nvvh = await bearer(t, 'nvvh-q1');
  const send = async (type: 'CCCD' | 'GPLX', extra: object = {}) =>
    post(nvvh, `/customer-accounts/${customer}/identity-documents`, {
      type, frontFileId: await photo(nvvh), docNumber: type === 'CCCD' ? '079 204 001234' : '790123456789', rentalOrderId: orderId, identityMatch: true,
      ...(type === 'GPLX' && { licenseClass: 'B', expiresAt: '2099-01-01T16:59:59Z' }), ...extra,
    });
  const documentsReady = async () => (await get(nvvh, `/rental-orders/${orderId}/handover-readiness`)).body.conditions[0].ok as boolean;
  return { orderId, customer, nvvh, send, documentsReady };
}

it('BR-P13 chỉ xóa ảnh đã đến hạn và lưu vết một lần', async () => {
  const { orderId, send, nvvh } = await orderFor(CAR);
  const frontFileId = await photo(nvvh);
  expect((await send('CCCD', { dateOfBirth: bornYearsAgo(30), frontFileId })).status).toBe(201);
  const files = t.app.get(FilesService);
  const [file] = await ownerQuery<{ object_key: string }>('SELECT object_key FROM stored_file WHERE id = $1', [frontFileId]);
  expect(await files.removeExpiredDocuments()).toBe(0);
  await ownerQuery("UPDATE rental_order SET status = 'SETTLED', settled_at = now() WHERE id = $1", [orderId]);
  expect(await files.removeExpiredDocuments()).toBe(0);
  t.clock.advance(1100 * 24 * 60);
  try {
    const remove = vi.spyOn(t.app.get(Storage), 'remove').mockRejectedValueOnce(new Error('Kho tạm ngắt'));
    try {
      expect(await files.removeExpiredDocuments()).toBe(0);
      expect(await files.removeExpiredDocuments()).toBe(1);
      expect(remove).toHaveBeenCalledTimes(2);
    } finally {
      remove.mockRestore();
    }
    await expect(files.read('IDENTITY_DOCUMENT', file!.object_key)).rejects.toThrow();
    expect(await files.removeExpiredDocuments()).toBe(0);
    expect(await ownerQuery(`SELECT 1 FROM identity_document d JOIN stored_file f USING(object_key)
      JOIN audit_event a ON a.entity_id = f.object_key WHERE f.id = $1 AND f.deleted_at IS NOT NULL AND a.action = 'DELETE_IDENTITY_DOCUMENT'`, [frontFileId])).toHaveLength(1);
  } finally {
    t.clock.reset();
  }
});

describe('tuổi tối thiểu theo hạng (BR-L03)', () => {
  it('xe gắn máy 16, hạng A1, A, B 18; sinh 29/02 đủ tuổi từ 01/03', () => {
    expect(['NONE', 'A1', 'A', 'B'].map(minimumAge)).toEqual([16, 18, 18, 18]);
    expect(oldEnough('2008-02-29', '2026-02-28', 18)).toBe(false);
    expect(oldEnough('2008-02-29', '2026-03-01', 18)).toBe(true);
    expect(oldEnough('2010-12-12', '2026-12-12', 16)).toBe(true);
  });

  it('khách 17 tuổi thuê xe cần hạng A1 bị 422 UNDERAGE và không lưu giấy tờ', async () => {
    const { customer, send, documentsReady } = await orderFor(A1);
    const res = await send('CCCD', { dateOfBirth: bornYearsAgo(17) });
    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual([{ code: 'UNDERAGE', target: 'dateOfBirth' }]);
    expect((await send('GPLX', { licenseClass: 'A1', dateOfBirth: bornYearsAgo(17) })).body.errors[0].code).toBe('UNDERAGE');
    expect(await ownerQuery('SELECT 1 FROM identity_document')).toHaveLength(0);
    expect(await ownerQuery('SELECT date_of_birth FROM account WHERE id = $1', [customer])).toEqual([{ date_of_birth: null }]);
    expect(await documentsReady()).toBe(false);
  });

  it('hạng A1: thiếu một ngày tới 18 tuổi bị chặn, đúng ngày thì đạt; máy chủ bỏ qua ô tuổi gửi lên', async () => {
    const { send } = await orderFor(A1);
    expect((await send('CCCD', { dateOfBirth: bornYearsAgo(18, 1) })).status).toBe(422);
    expect((await send('CCCD', { dateOfBirth: bornYearsAgo(18, 1), ageOk: true })).status).toBe(400);
    expect((await send('CCCD', { dateOfBirth: bornYearsAgo(18) })).body).toMatchObject({ ageOk: true, documentsVerified: false });
  });

  it('xe gắn máy: 15 tuổi bị chặn, 16 tuổi đạt và không cần GPLX', async () => {
    const { send, documentsReady } = await orderFor(MOPED);
    expect((await send('CCCD', { dateOfBirth: bornYearsAgo(16, 1) })).body.errors[0].code).toBe('UNDERAGE');
    expect((await send('CCCD', { dateOfBirth: bornYearsAgo(16) })).body).toMatchObject({ licenseOk: true, documentsVerified: true });
    expect(await documentsReady()).toBe(true);
  });
});

describe('giấy tờ khi giao xe', () => {
  it('thiếu ngày sinh thì hỏi; đủ CCCD và GPLX thì xác minh đạt, số được mã hóa và che', async () => {
    const { orderId, send, documentsReady, nvvh } = await orderFor(CAR);
    expect((await send('CCCD')).body.errors).toEqual([{ field: 'dateOfBirth', code: 'REQUIRED' }]);
    expect((await send('CCCD', { dateOfBirth: bornYearsAgo(30), identityMatch: false })).body.errors).toEqual([{ field: 'identityMatch', code: 'REQUIRED' }]);
    const front = await photo(nvvh);
    const cccd = await send('CCCD', { dateOfBirth: bornYearsAgo(30), frontFileId: front });
    expect(cccd.body).toMatchObject({ docNumberMasked: '********1234', documentsVerified: false, licenseOk: false });
    expect(await documentsReady()).toBe(false);
    expect((await send('GPLX')).body).toMatchObject({ documentsVerified: true, expiresAt: '2099-01-01' });
    expect(await documentsReady()).toBe(true);
    expect(await ownerQuery('SELECT identity_match, age_ok, license_class_checked, result FROM renter_verification WHERE rental_order_id = $1', [orderId]))
      .toEqual([{ identity_match: true, age_ok: true, license_class_checked: true, result: 'PASSED' }]);
    const stored = await ownerQuery<{ doc_number_enc: string }>(`SELECT doc_number_enc FROM identity_document WHERE doc_type = 'CCCD'`);
    expect(stored[0]!.doc_number_enc).toMatch(/^v1:/);
    expect(stored[0]!.doc_number_enc).not.toContain('079204001234');

    expect((await get(nvvh, `/files/${front}`)).status).toBe(200);
    expect((await get(await bearer(t, 'nvvh-q3'), `/files/${front}`)).status).toBe(403);
    expect((await get(await bearer(t, 'kh1'), `/files/${front}`)).status).toBe(403);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE action = 'VIEW_IDENTITY_DOCUMENT'`)).toHaveLength(1);

    const found = await get(nvvh, `/customer-accounts?docNumber=079204-001234`);
    expect(found.body.items).toEqual([expect.objectContaining({ id: await customerId('kh1') })]);
    expect(found.headers['cache-control']).toBe('no-store');
  });

  it('GPLX không đủ hạng hoặc hết hạn trước giờ nhận bị 422; B2 cũ lái được ô tô 5 chỗ', async () => {
    const { send } = await orderFor(CAR);
    await send('CCCD', { dateOfBirth: bornYearsAgo(30) });
    expect((await send('GPLX', { licenseClass: 'A1' })).body.errors).toEqual([{ code: 'LICENSE_CLASS_INSUFFICIENT', target: 'licenseClass' }]);
    expect((await send('GPLX', { expiresAt: new Date().toISOString() })).body.errors).toEqual([{ code: 'LICENSE_EXPIRED', target: 'expiresAt' }]);
    expect((await send('GPLX', { expiresAt: undefined })).body.errors).toEqual([{ field: 'expiresAt', code: 'REQUIRED' }]);
    expect((await send('GPLX', { licenseClass: 'B2' })).body.documentsVerified).toBe(true);
  });

  it('xe trên 125 cc: A1 không đủ, A không thời hạn thì đạt', async () => {
    const { send } = await orderFor(A);
    await send('CCCD', { dateOfBirth: bornYearsAgo(30) });
    expect((await send('GPLX', { licenseClass: 'A1', expiresAt: undefined })).body.errors[0].code).toBe('LICENSE_CLASS_INSUFFICIENT');
    expect((await send('GPLX', { licenseClass: 'A', expiresAt: undefined })).body).toMatchObject({ documentsVerified: true, expiresAt: null });
  });

  it('handover-readiness gom đủ điều kiện khi biên bản đã ghi nhận', async () => {
    const { q1, vios, car } = await setup();
    await car(vios, q1);
    const orderId = await book(await bearer(t, 'kh1'), bodyFor(vios, q1, { pickupAt: new Date(Date.now() + 3600_000).toISOString(), returnAt: at(2) }));
    await t.app.get(OrderCommandsService).prepareVehicles();
    const nvvh = await bearer(t, 'nvvh-q1');
    await t.http().put(`/api/v1/inspections/${randomUUID()}`).set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: orderId, type: 'PICKUP' });
    expect((await get(nvvh, `/rental-orders/${orderId}/handover-readiness`)).body).toEqual({
      orderId, ready: false,
      conditions: [{ code: 'RENTER_DOCUMENTS_VALID', ok: false }, { code: 'CONTRACT_ACCEPTED', ok: false }, { code: 'DEPOSIT_HELD', ok: false }, { code: 'INSPECTION_RECORDED', ok: false }, { code: 'RENTAL_FEE_PAID', ok: false }],
    });
    expect((await get(await bearer(t, 'nvvh-q3'), `/rental-orders/${orderId}/handover-readiness`)).status).toBe(403);
  });
});

describe('hồ sơ khách tại quầy', () => {
  it('NVVH tạo không cần email, tìm theo số điện thoại; trùng thì 409; IT Admin xem danh sách', async () => {
    const nvvh = await bearer(t, 'nvvh-q1');
    const created = await post(nvvh, '/customer-accounts', { fullName: 'Vũ Hà', phone: '0911 111 111' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ fullName: 'Vũ Hà', phone: '0911111111', email: null });
    expect((await get(nvvh, '/customer-accounts?phone=0911111111')).body.items).toEqual([created.body]);
    expect((await get(nvvh, '/customer-accounts')).body.errors).toEqual([{ field: 'phone', code: 'REQUIRED' }]);
    const again = await post(nvvh, '/customer-accounts', { fullName: 'Người khác', phone: '0911111111' });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'ACCOUNT_ALREADY_EXISTS', existingCustomerId: created.body.id });
    const admin = await get(await bearer(t, 'it1'), '/customer-accounts?q=0911111111');
    expect(admin.body.items).toEqual([expect.objectContaining({ id: created.body.id, status: 'ACTIVE', etag: '"v1"' })]);
    expect((await get(await bearer(t, 'rom1'), '/customer-accounts?phone=0911111111')).status).toBe(403);
  });
});

describe('cấu hình khóa giấy tờ', () => {
  it('thiếu hoặc sai độ dài thì không khởi động và không in giá trị', () => {
    const env = { ...process.env, IDENTITY_DOC_KEY: 'c2hvcnQta2V5' };
    expect(() => loadConfig(env)).toThrow(/IDENTITY_DOC_KEY phải là 32 byte/);
    expect(() => loadConfig(env)).not.toThrow(/c2hvcnQta2V5/);
    expect(() => loadConfig({ ...env, IDENTITY_DOC_KEY: '' })).toThrow(/IDENTITY_DOC_KEY là bắt buộc/);
  });
});
