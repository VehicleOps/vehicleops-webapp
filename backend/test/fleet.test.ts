import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { await resetData(t); });

const branch = async (name: string) => (await ownerQuery<{ id: string }>(`SELECT id FROM branch WHERE name = $1`, [name]))[0]!.id;
const car = { brand: 'Toyota', modelName: 'Vios', modelYear: 2024, vehicleType: 'CAR', energySource: 'GASOLINE', seatingCapacity: 5, engineCc: 1496 };
const moped = { brand: 'Honda', modelName: 'Vision', modelYear: 2024, vehicleType: 'MOPED', energySource: 'GASOLINE', seatingCapacity: 2, engineCc: 49 };

async function createModel(auth: string, body: object = car) {
  return t.http().post('/api/v1/vehicle-models').set('Authorization', auth).send(body);
}

describe('mẫu xe (C-80)', () => {
  it('công khai đọc được; chỉ ROM ghi', async () => {
    expect((await t.http().get('/api/v1/vehicle-models')).body).toEqual({ items: [], meta: { total: 0 } });
    expect((await createModel(await bearer(t, 'gd1'))).status).toBe(403);
    expect((await createModel(await bearer(t, 'nvvh-q1'))).status).toBe(403);
    expect((await createModel('')).status).toBe(401);
  });

  it('tạo mẫu xe kèm giá đầu tiên; hạng GPLX dẫn xuất từ loại xe, công suất, số chỗ', async () => {
    const auth = await bearer(t, 'rom1');
    const a = await createModel(auth, { ...car, dailyRate: 800000, hourlyRate: 100000, depositAmount: 5000000 });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ brand: 'Toyota', vehicleType: 'CAR', requiredLicenseClass: 'B', dailyRate: 800000, depositAmount: 5000000, version: 1, etag: '"v1"' });
    expect(a.body.hourlyRate).toBe(100000);
    expect(a.headers.location).toBe(`/api/v1/vehicle-models/${a.body.id as string}`);
    expect((await createModel(auth, moped)).body.requiredLicenseClass).toBe('NONE');
    expect((await createModel(auth, { ...moped, modelName: 'SH 150', vehicleType: 'MOTORCYCLE', engineCc: 150 })).body.requiredLicenseClass).toBe('A');
    expect((await createModel(auth, { ...moped, modelName: 'Wave', vehicleType: 'MOTORCYCLE', engineCc: 110 })).body.requiredLicenseClass).toBe('A1');
    const ev = await createModel(auth, { brand: 'VinFast', modelName: 'Feliz S', modelYear: 2025, vehicleType: 'MOPED', energySource: 'ELECTRIC', seatingCapacity: 2, motorPowerKw: 1.8 });
    expect(ev.body).toMatchObject({ energySource: 'ELECTRIC', engineCc: null, motorPowerKw: 1.8, requiredLicenseClass: 'NONE' });
    const list = await t.http().get('/api/v1/vehicle-models').query({ energySource: 'ELECTRIC' });
    expect(list.body.items).toHaveLength(1);
  });

  it('ràng buộc theo ERD trả 400 theo trường; trùng mẫu thì 409', async () => {
    const auth = await bearer(t, 'rom1');
    const fields = async (b: object) => (await createModel(auth, b)).body.errors as { field: string; code: string }[];
    expect(await fields({ ...car, engineCc: undefined })).toEqual([{ field: 'engineCc', code: 'REQUIRED' }]);
    expect(await fields({ ...car, motorPowerKw: 3 })).toEqual([{ field: 'motorPowerKw', code: 'INVALID_VALUE' }]);
    expect(await fields({ ...car, seatingCapacity: 9 })).toEqual([{ field: 'seatingCapacity', code: 'OUT_OF_RANGE' }]);
    expect(await fields({ ...moped, engineCc: 110 })).toEqual([{ field: 'engineCc', code: 'OUT_OF_RANGE' }]);
    expect(await fields({ ...moped, vehicleType: 'MOTORCYCLE', engineCc: 50 })).toEqual([{ field: 'engineCc', code: 'OUT_OF_RANGE' }]);
    expect(await fields({ ...car, dailyRate: 800000, depositAmount: 1 })).toEqual([{ field: 'hourlyRate', code: 'REQUIRED' }]);
    expect((await createModel(auth, { ...car, vehicleType: 'TRUCK' })).status).toBe(400);
    expect((await createModel(auth)).status).toBe(201);
    expect((await createModel(auth, { ...car, brand: 'TOYOTA' })).body.code).toBe('MODEL_ALREADY_EXISTS');
  });

  it('PATCH cần If-Match; thông số không hợp lệ sau khi sửa bị từ chối', async () => {
    const auth = await bearer(t, 'rom1');
    const m = (await createModel(auth)).body;
    const patch = (body: object, ifMatch?: string) => {
      const r = t.http().patch(`/api/v1/vehicle-models/${m.id as string}`).set('Authorization', auth);
      return (ifMatch ? r.set('If-Match', ifMatch) : r).send(body);
    };
    expect((await patch({ modelYear: 2025 })).status).toBe(428);
    expect((await patch({ modelYear: 2025 }, '"v9"')).status).toBe(412);
    expect((await patch({ seatingCapacity: 12 }, '"v1"')).body.errors).toEqual([{ field: 'seatingCapacity', code: 'OUT_OF_RANGE' }]);
    const ok = await patch({ modelYear: 2025 }, '"v1"');
    expect(ok.body).toMatchObject({ modelYear: 2025, version: 2 });
  });
});

describe('bảng giá và mức cọc', () => {
  it('đặt giá hiệu lực ngay làm giá cũ thành đã thay thế; mẫu xe phản ánh giá hiện hành', async () => {
    const auth = await bearer(t, 'rom1');
    const model = (await createModel(auth, { ...car, dailyRate: 800000, hourlyRate: 100000, depositAmount: 5000000 })).body;
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    const res = await t.http().post('/api/v1/price-lists').set('Authorization', auth).send({ effectiveFrom: today, items: [{ vehicleModelId: model.id, dailyRate: 900000, hourlyRate: 120000, depositAmount: 6000000 }] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'CURRENT', effectiveFrom: today, items: [{ vehicleModelId: model.id, dailyRate: 900000, hourlyRate: 120000, depositAmount: 6000000 }] });
    const lists = await t.http().get('/api/v1/price-lists');
    expect(lists.body.items.map((l: { status: string }) => l.status)).toEqual(['CURRENT', 'SUPERSEDED']);
    expect((await t.http().get(`/api/v1/vehicle-models/${model.id as string}`)).body).toMatchObject({ dailyRate: 900000, depositAmount: 6000000 });
  });

  it('QT-21d: ngày hiệu lực ở quá khứ bị từ chối; giá tương lai chờ tới ngày; đơn chốt giữ giá cũ qua dòng giá cũ', async () => {
    const auth = await bearer(t, 'rom1');
    const model = (await createModel(auth, { ...car, dailyRate: 800000, hourlyRate: 100000, depositAmount: 5000000 })).body;
    const post = (effectiveFrom: string, daily: number) => t.http().post('/api/v1/price-lists').set('Authorization', auth).send({ effectiveFrom, items: [{ vehicleModelId: model.id, dailyRate: daily, hourlyRate: 100000, depositAmount: 5000000 }] });
    expect((await post('2020-01-01', 1)).body.errors).toEqual([{ field: 'effectiveFrom', code: 'MUST_NOT_BE_PAST' }]);
    const future = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);
    const scheduled = await post(future, 950000);
    expect(scheduled.body.status).toBe('SCHEDULED');
    expect((await t.http().get(`/api/v1/vehicle-models/${model.id as string}`)).body.dailyRate).toBe(800000);
    expect((await post(future, 970000)).body.errors).toEqual([{ field: 'effectiveFrom', code: 'LESS_THAN_PREVIOUS' }]);
    t.clock.advance(6 * 24 * 60);
    expect((await t.http().get(`/api/v1/vehicle-models/${model.id as string}`)).body.dailyRate).toBe(950000);
    // dòng giá cũ vẫn còn nguyên để đơn đã chốt tham chiếu (BR-S15)
    expect(await ownerQuery(`SELECT 1 FROM price_list WHERE model_id = $1`, [model.id])).toHaveLength(2);
  });

  it('chỉ ROM đặt giá; mẫu xe lạ hoặc trùng bị từ chối', async () => {
    const auth = await bearer(t, 'rom1');
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    const model = (await createModel(auth)).body;
    const item = { vehicleModelId: model.id, dailyRate: 900000, hourlyRate: 120000, depositAmount: 1 };
    expect((await t.http().post('/api/v1/price-lists').set('Authorization', auth).send({ effectiveFrom: today, items: [{ ...item, hourlyRate: undefined }] })).status).toBe(400);
    expect((await t.http().post('/api/v1/price-lists').set('Authorization', await bearer(t, 'gd1')).send({ effectiveFrom: today, items: [item] })).status).toBe(403);
    expect((await t.http().post('/api/v1/price-lists').set('Authorization', auth).send({ effectiveFrom: today, items: [{ ...item, vehicleModelId: '00000000-0000-4000-8000-000000000000' }] })).body.errors).toEqual([{ field: 'items[0].vehicleModelId', code: 'INVALID_VALUE' }]);
    expect((await t.http().post('/api/v1/price-lists').set('Authorization', auth).send({ effectiveFrom: today, items: [item, item] })).status).toBe(400);
    expect((await t.http().post('/api/v1/price-lists').set('Authorization', auth).send({ effectiveFrom: today, items: [] })).status).toBe(400);
  });
});

describe('phương tiện (WI-13)', () => {
  const vehicleBody = (modelId: string, branchId: string, extra: object = {}) => ({ modelId, branchId, plate: '51a-123.45', vin: 'RLHPC0420NY123456', odo: 1200, ...extra });
  const docs = [
    { docType: 'REGISTRATION', docNumber: 'DK-1' },
    { docType: 'TECHNICAL_INSPECTION', docNumber: 'DKT-1', validUntil: '2030-01-01' },
    { docType: 'LIABILITY_INSURANCE', docNumber: 'BH-1', validUntil: '2030-01-01' },
  ];

  async function setup() {
    const rom = await bearer(t, 'rom1');
    const model = (await createModel(rom)).body.id as string;
    const q1 = await branch('Chi nhánh Quận 1');
    const created = await t.http().post('/api/v1/vehicles').set('Authorization', rom).send(vehicleBody(model, q1));
    return { rom, model, q1, q3: await branch('Chi nhánh Quận 3'), td: await branch('Chi nhánh Thủ Đức'), vehicle: created.body };
  }

  it('D-09: xe mới ngưng khai thác; biển số chuẩn hóa; trùng biển số hoặc số khung thì 409; ngoài phạm vi chi nhánh thì 403', async () => {
    const { rom, model, q1, td, vehicle } = await setup();
    expect(vehicle).toMatchObject({ plate: '51A-123.45', status: 'OUT_OF_SERVICE', odo: 1200, branchId: q1, modelName: 'Toyota Vios', documents: [], version: 1, etag: '"v1"' });
    const dup = (extra: object) => t.http().post('/api/v1/vehicles').set('Authorization', rom).send(vehicleBody(model, q1, extra));
    expect((await dup({})).body.code).toBe('PLATE_ALREADY_EXISTS');
    expect((await dup({ plate: '59X1-999.99' })).body.code).toBe('VIN_ALREADY_EXISTS');
    expect((await t.http().post('/api/v1/vehicles').set('Authorization', rom).send(vehicleBody(model, td, { plate: '59X1-111.11', vin: 'RLHPC0420NY654321' }))).status).toBe(403);
    expect((await dup({ plate: '59X1-222.22', vin: 'RLHPC0420NY000001', modelId: '00000000-0000-4000-8000-000000000000' })).body.errors).toEqual([{ field: 'modelId', code: 'INVALID_VALUE' }]);
    expect((await dup({ vin: 'abc' })).status).toBe(400);
  });

  it('T-11, NFR-01: NVVH và ROM chỉ thấy xe chi nhánh mình; truy cập theo mã vẫn bị chặn; Giám đốc thấy tất cả', async () => {
    const { vehicle, q3, model, rom } = await setup();
    await t.http().post('/api/v1/vehicles').set('Authorization', rom).send(vehicleBody(model, q3, { plate: '51K-246.80', vin: 'RLHPC0420NY222222' }));
    const ids = async (who: string) => ((await t.http().get('/api/v1/vehicles').set('Authorization', await bearer(t, who))).body.items as { plate: string }[]).map((v) => v.plate).sort();
    expect(await ids('nvvh-q1')).toEqual(['51A-123.45']);
    expect(await ids('nvvh-q3')).toEqual(['51K-246.80']);
    expect(await ids('rom1')).toEqual(['51A-123.45', '51K-246.80']);
    expect(await ids('gd1')).toEqual(['51A-123.45', '51K-246.80']);
    expect((await t.http().get(`/api/v1/vehicles/${vehicle.id as string}`).set('Authorization', await bearer(t, 'nvvh-q3'))).status).toBe(403);
    expect((await t.http().get(`/api/v1/vehicles/${vehicle.id as string}`).set('Authorization', await bearer(t, 'nvvh-q1'))).status).toBe(200);
    expect((await t.http().get('/api/v1/vehicles').query({ branchId: q3 }).set('Authorization', await bearer(t, 'nvvh-q1'))).status).toBe(403);
    expect((await t.http().get('/api/v1/vehicles').set('Authorization', await bearer(t, 'kh1'))).status).toBe(403);
    expect((await t.http().get('/api/v1/vehicles').query({ q: '246' }).set('Authorization', await bearer(t, 'rom1'))).body.meta.total).toBe(1);
    expect((await t.http().patch(`/api/v1/vehicles/${vehicle.id as string}`).set('Authorization', await bearer(t, 'nvvh-q1')).set('If-Match', '"v1"').send({ color: 'Đỏ' })).status).toBe(403);
  });

  it('V01: chưa đủ giấy tờ thì 422; đủ ba loại còn hạn thì AVAILABLE; không kích hoạt lại', async () => {
    const { rom, vehicle } = await setup();
    const path = `/api/v1/vehicles/${vehicle.id as string}`;
    const activate = (ifMatch: string) => t.http().post(`${path}/activate`).set('Authorization', rom).set('If-Match', ifMatch);
    expect((await t.http().get(path).set('Authorization', rom)).body.allowedActions).toEqual(['activate', 'retire']);
    const none = await activate('"v1"');
    expect(none.status).toBe(422);
    expect(none.body.errors.map((e: { target: string }) => e.target)).toEqual(['REGISTRATION', 'TECHNICAL_INSPECTION', 'LIABILITY_INSURANCE']);

    await t.http().post(`${path}/documents`).set('Authorization', rom).send({ docType: 'REGISTRATION', docNumber: 'DK-1' });
    await t.http().post(`${path}/documents`).set('Authorization', rom).send({ docType: 'TECHNICAL_INSPECTION', docNumber: 'DKT-0', validUntil: '2020-01-01' });
    await t.http().post(`${path}/documents`).set('Authorization', rom).send({ docType: 'LIABILITY_INSURANCE', docNumber: 'BH-1', validUntil: '2030-01-01' });
    const expired = await activate('"v1"');
    expect(expired.body.errors).toEqual([{ code: 'DOCUMENT_EXPIRED', target: 'TECHNICAL_INSPECTION' }]);

    // D-29: có bản mới còn hạn thì bản cũ hết hạn không chặn nữa
    await t.http().post(`${path}/documents`).set('Authorization', rom).send({ docType: 'TECHNICAL_INSPECTION', docNumber: 'DKT-1', validUntil: '2030-01-01' });
    expect((await t.http().post(`${path}/activate`).set('Authorization', rom)).status).toBe(428);
    expect((await activate('"v7"')).status).toBe(412);
    const ok = await activate('"v1"');
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ status: 'AVAILABLE', version: 2, docsExpireAt: '2030-01-01' });
    expect((await activate('"v2"')).status).toBe(409);
    // D-63: xe vừa khôi phục sau khi từng khai thác chỉ cho khôi phục và thanh lý, không cho kích hoạt lần đầu.
    expect((await t.http().get(path).set('Authorization', rom)).body.allowedActions).toEqual([]);
    await ownerQuery(`UPDATE vehicle SET status = 'OUT_OF_SERVICE' WHERE id = $1`, [vehicle.id]);
    expect((await t.http().get(path).set('Authorization', rom)).body.allowedActions).toEqual(['restore', 'retire']);
    expect((await t.http().get(path).set('Authorization', await bearer(t, 'nvvh-q1'))).body.allowedActions).toEqual([]);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE entity_type = 'Vehicle' AND entity_id = $1 AND action = 'ACTIVATE' AND from_state = 'OUT_OF_SERVICE' AND to_state = 'AVAILABLE'`, [vehicle.id])).toHaveLength(1);
  });

  it('D-29: xe máy không cần đăng kiểm, bảo hiểm cũ hết hạn không chặn; giấy tờ cấp ở tương lai không tính', async () => {
    const { rom, q1 } = await setup();
    const model = (await createModel(rom, moped)).body.id as string;
    const bike = (await t.http().post('/api/v1/vehicles').set('Authorization', rom).send(vehicleBody(model, q1, { plate: '59X1-333.33', vin: 'RLHPC0420NY333333' }))).body;
    const path = `/api/v1/vehicles/${bike.id as string}`;
    const add = (body: object) => t.http().post(`${path}/documents`).set('Authorization', rom).send(body);
    const activate = () => t.http().post(`${path}/activate`).set('Authorization', rom).set('If-Match', '"v1"');
    expect((await add({ docType: 'LIABILITY_INSURANCE', docNumber: 'BH-0' })).body.errors).toEqual([{ field: 'validUntil', code: 'REQUIRED' }]);
    await add({ docType: 'REGISTRATION', docNumber: 'DK-2', issuedAt: '2099-01-01' });
    await add({ docType: 'LIABILITY_INSURANCE', docNumber: 'BH-0', validUntil: '2020-01-01' });
    expect((await activate()).body.errors).toEqual([{ code: 'VEHICLE_DOCUMENTS_INVALID', target: 'REGISTRATION' }, { code: 'DOCUMENT_EXPIRED', target: 'LIABILITY_INSURANCE' }]);
    await add({ docType: 'REGISTRATION', docNumber: 'DK-3' });
    await add({ docType: 'LIABILITY_INSURANCE', docNumber: 'BH-1', validUntil: '2030-01-01' });
    const ok = await activate();
    expect(ok.body).toMatchObject({ status: 'AVAILABLE', docsExpireAt: '2030-01-01' });
    expect(await ownerQuery(`SELECT 1 FROM vehicle WHERE id = $1 AND activated_at IS NOT NULL`, [bike.id])).toHaveLength(1);
  });

  it('hai lệnh kích hoạt song song cùng ETag: một thành công, một 412', async () => {
    const { rom, vehicle } = await setup();
    const path = `/api/v1/vehicles/${vehicle.id as string}`;
    for (const d of docs) await t.http().post(`${path}/documents`).set('Authorization', rom).send(d);
    const results = await Promise.all([1, 2].map(() => t.http().post(`${path}/activate`).set('Authorization', rom).set('If-Match', '"v1"')));
    expect(results.map((r) => r.status).sort()).toEqual([200, 412]);
  });

  it('V14 và V16: khôi phục về kiểm tra sẵn sàng khi giấy tờ hợp lệ; thanh lý chỉ từ ngưng khai thác và không đảo ngược', async () => {
    const { rom, vehicle } = await setup();
    const path = `/api/v1/vehicles/${vehicle.id as string}`;
    for (const d of docs) await t.http().post(`${path}/documents`).set('Authorization', rom).send(d);
    const cmd = (name: string, ifMatch: string) => t.http().post(`${path}/${name}`).set('Authorization', rom).set('If-Match', ifMatch);
    expect((await cmd('restore', '"v1"')).status).toBe(409);
    expect((await cmd('activate', '"v1"')).status).toBe(200);
    expect((await cmd('retire', '"v2"')).status).toBe(409);
    await ownerQuery(`UPDATE vehicle SET status = 'OUT_OF_SERVICE', version = version + 1 WHERE id = $1`, [vehicle.id]);
    const restored = await cmd('restore', '"v3"');
    expect(restored.body.status).toBe('CLEANING');
    await ownerQuery(`UPDATE vehicle SET status = 'OUT_OF_SERVICE', version = version + 1 WHERE id = $1`, [vehicle.id]);
    const retired = await cmd('retire', '"v5"');
    expect(retired.body).toMatchObject({ status: 'RETIRED' });
    expect(retired.body.retiredAt).toBeTruthy();
    expect((await cmd('restore', retired.headers.etag as string)).status).toBe(409);
    expect((await t.http().patch(path).set('Authorization', rom).set('If-Match', retired.headers.etag as string).send({ color: 'Xanh' })).status).toBe(409);
    expect((await t.http().get('/api/v1/branches').set('Authorization', rom)).body.items.find((b: { id: string }) => b.id === vehicle.branchId).vehicleCount).toBe(0);
  });

  it('PATCH đổi biển số và màu; giấy tờ sai ngày thì 400; danh sách giấy tờ theo xe', async () => {
    const { rom, vehicle } = await setup();
    const path = `/api/v1/vehicles/${vehicle.id as string}`;
    const ok = await t.http().patch(path).set('Authorization', rom).set('If-Match', '"v1"').send({ plate: '51b-999.99', color: 'Trắng' });
    expect(ok.body).toMatchObject({ plate: '51B-999.99', color: 'Trắng', version: 2 });
    expect((await t.http().post(`${path}/documents`).set('Authorization', rom).send({ docType: 'REGISTRATION', docNumber: 'X', validUntil: '31/12/2030' })).body.errors).toEqual([{ field: 'validUntil', code: 'INVALID_DATE' }]);
    expect((await t.http().post(`${path}/documents`).set('Authorization', rom).send({ docType: 'REGISTRATION', docNumber: 'X', issuedAt: '2026-05-01', validUntil: '2026-04-01' })).body.errors).toEqual([{ field: 'validUntil', code: 'BEFORE_FROM' }]);
    await t.http().post(`${path}/documents`).set('Authorization', rom).send({ docType: 'REGISTRATION', docNumber: 'DK-9' });
    expect((await t.http().get(`${path}/documents`).set('Authorization', await bearer(t, 'nvvh-q1'))).body).toHaveLength(1);
  });
});
