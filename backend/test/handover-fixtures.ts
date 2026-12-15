import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { Storage } from '../src/platform/storage';
import { OrderCommandsService } from '../src/modules/rental/order-commands.service';
import { bearer, ownerQuery, type Started } from './helpers';
import { at, bodyFor, customerId, rentalApi } from './rental-fixtures';

export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
export const GROUPS = ['ODO', 'NHIEN_LIEU', 'NGOAI_THAT', 'AN_TOAN', 'NOI_THAT', 'PHU_KIEN'];

export const section = (group: string, photoFileIds: string[] = [], extra: object = {}) => ({
  items: [], photoFileIds, ...(group === 'ODO' && { odo: 1000 }), ...(group === 'NHIEN_LIEU' && { energyLevel: 80 }), ...extra,
});

export function inspectionApi(app: () => Started) {
  const api = (auth: string) => ({
    get: (path: string) => app().http().get(`/api/v1${path}`).set('Authorization', auth),
    put: (path: string, body: object) => app().http().put(`/api/v1${path}`).set('Authorization', auth).set('Idempotency-Key', randomUUID()).send(body),
    post: (path: string, version?: number, body: object = {}) => {
      const req = app().http().post(`/api/v1${path}`).set('Authorization', auth);
      return (version === undefined ? req : req.set('If-Match', `"v${version}"`)).send(body);
    },
  });

  // body null: xin URL nhưng không tải lên.
  async function upload(auth: string, purpose: 'INSPECTION_PHOTO' | 'SIGNATURE' | 'IDENTITY_DOCUMENT' | 'INCIDENT_PHOTO' = 'INSPECTION_PHOTO', body: Buffer | null = JPEG) {
    const res = await api(auth).post('/uploads', undefined, { purpose, contentType: 'image/jpeg', sizeBytes: JPEG.length });
    const fileId = res.body.fileId as string;
    if (body) {
      const [file] = await ownerQuery<{ object_key: string }>('SELECT object_key FROM stored_file WHERE id = $1', [fileId]);
      await app().app.get(Storage).put({ bucket: purpose === 'IDENTITY_DOCUMENT' ? 'identity' : 'general', key: file!.object_key }, body, 'image/jpeg');
    }
    return fileId;
  }

  async function fill(auth: string, id: string) {
    const photos = await Promise.all([upload(auth), upload(auth), upload(auth), upload(auth), upload(auth)]);
    let version = 0;
    for (const group of GROUPS) {
      const ids = group === 'ODO' ? photos.slice(0, 1) : group === 'NGOAI_THAT' ? photos.slice(1) : [];
      const res = await api(auth).put(`/inspections/${id}/sections/${group}`, section(group, ids));
      expect(res.status).toBe(200);
      version = res.body.version;
    }
    return { version, photos };
  }

  return { api, upload, fill };
}

// Giờ Việt Nam theo đồng hồ giả của ứng dụng, lệch `offsetHours`.
const vnTime = (app: () => Started, offsetHours: number) => new Date(app().clock.now().getTime() + (7 + offsetHours) * 3600_000).toISOString();

export function handoverApi(app: () => Started) {
  const { setup, book } = rentalApi(app);
  const { api, upload, fill } = inspectionApi(app);
  const commands = () => app().app.get(OrderCommandsService);

  // Đơn của kh1 nhận sau một giờ (trong khoảng đệm 120 phút).
  async function soonOrder(extra: object = {}) {
    const s = await setup();
    const vehicleId = await s.car(s.vios, s.q1);
    const orderId = await book(await bearer(app(), 'kh1'), bodyFor(s.vios, s.q1, { pickupAt: new Date(Date.now() + 3600_000).toISOString(), returnAt: at(2), ...extra }));
    return { ...s, orderId, vehicleId, nvvh: await bearer(app(), 'nvvh-q1') };
  }

  async function openShift(rom: string, branchId: string, staff: string, openingBalance = 0) {
    const start = vnTime(app, -1);
    const res = await api(rom).post('/shifts', undefined, { branchId, date: start.slice(0, 10), startTime: start.slice(11, 16), endTime: vnTime(app, 7).slice(11, 16), staffIds: [await customerId(staff)] });
    expect(res.status).toBe(201);
    const opened = await app().http().post('/api/v1/shifts/' + (res.body.id as string) + '/open')
      .set('Authorization', await bearer(app(), staff)).set('Idempotency-Key', randomUUID()).send({ openingBalance });
    expect(opened.status).toBe(201);
  }

  async function payDeposit(rom: string, branchId: string, nvvh: string, orderId: string) {
    await openShift(rom, branchId, 'nvvh-q1');
    const paid = await app().http().post('/api/v1/payments/cash').set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: orderId, purpose: 'DEPOSIT', amount: 5000000 });
    expect(paid.status).toBe(201);
  }

  // D-42: thu đúng số máy chủ báo còn phải thu; cần ca đang mở.
  async function payRental(nvvh: string, orderId: string) {
    const due = (await api(nvvh).get(`/rental-orders/${orderId}`)).body.rentalFeeDue as number;
    expect(due).toBeGreaterThan(0);
    const paid = await app().http().post('/api/v1/payments/cash').set('Authorization', nvvh).set('Idempotency-Key', randomUUID()).send({ rentalOrderId: orderId, purpose: 'RENTAL', amount: due });
    expect(paid.status).toBe(201);
  }

  async function acceptContract(nvvh: string, orderId: string) {
    const version = (await api(nvvh).get(`/rental-orders/${orderId}`)).body.version as number;
    expect((await api(nvvh).post(`/rental-orders/${orderId}/contract/accept`, version)).status).toBe(200);
  }

  async function verifyRenter(nvvh: string, orderId: string) {
    const customer = await customerId('kh1');
    for (const type of ['CCCD', 'GPLX']) {
      const res = await api(nvvh).post(`/customer-accounts/${customer}/identity-documents`, undefined, {
        type, frontFileId: await upload(nvvh, 'IDENTITY_DOCUMENT'), docNumber: '079204001234', rentalOrderId: orderId, identityMatch: true, dateOfBirth: '1996-05-01',
        ...(type === 'GPLX' && { licenseClass: 'B', expiresAt: '2099-01-01T16:59:59Z' }),
      });
      expect(res.status).toBe(201);
    }
  }

  // Lập đủ sáu nhóm và gửi biên bản.
  async function recordedInspection(nvvh: string, orderId: string, type: 'PICKUP' | 'RETURN' = 'PICKUP') {
    const id = randomUUID();
    expect((await api(nvvh).put(`/inspections/${id}`, { rentalOrderId: orderId, type })).status).toBe(201);
    const filled = await fill(nvvh, id);
    const res = await api(nvvh).post(`/inspections/${id}/submit`, filled.version);
    expect(res.status).toBe(200);
    return { id, version: res.body.version as number, photos: filled.photos };
  }

  const confirm = (auth: string, id: string, version: number, body: object, key: string = randomUUID()) =>
    app().http().post(`/api/v1/inspections/${id}/confirm`).set('Authorization', auth).set('If-Match', `"v${version}"`).set('Idempotency-Key', key).send(body);

  const sign = async (auth: string, id: string, version: number) =>
    confirm(auth, id, version, { customerAcknowledged: true, customerSignatureFileId: await upload(auth, 'SIGNATURE') });

  // Đơn đã giao xe: xe đang cho thuê, cọc 5.000.000 đã thu.
  async function deliveredOrder(extra: object = {}) {
    const s = await soonOrder(extra);
    await payDeposit(s.rom, s.q1, s.nvvh, s.orderId);
    await payRental(s.nvvh, s.orderId);
    await acceptContract(s.nvvh, s.orderId);
    await verifyRenter(s.nvvh, s.orderId);
    await commands().prepareVehicles();
    const pickup = await recordedInspection(s.nvvh, s.orderId);
    expect((await sign(s.nvvh, pickup.id, pickup.version)).status).toBe(200);
    return { ...s, pickupId: pickup.id };
  }

  return { soonOrder, openShift, payDeposit, payRental, acceptContract, verifyRenter, recordedInspection, confirm, sign, deliveredOrder, commands };
}
