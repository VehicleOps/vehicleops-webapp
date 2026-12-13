import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RiskService } from '../src/modules/rental/risk.service';
import { bearer, ownerQuery, resetData, startApp, type Started } from './helpers';
import { at, bodyFor, branch, customerId, rentalApi } from './rental-fixtures';

let t: Started;
beforeAll(async () => { t = await startApp(); });
afterAll(async () => { await t.app.close(); });
beforeEach(async () => { await resetData(t); });

const { setup, submit, result, setParameter, settledRental } = rentalApi(() => t);

// Lượt giữ xe có sẵn: đơn đã xác nhận cùng hold (đã gồm đệm).
async function hold(vehicleId: string, start: string, end: string) {
  const [order] = await ownerQuery<{ id: string }>(
    `INSERT INTO rental_order (customer_id, model_id, vehicle_id, pickup_branch_id, return_branch_id, channel, status, pickup_at, return_at)
     SELECT a.id, v.model_id, v.id, v.managing_branch_id, v.managing_branch_id, 'ONLINE', 'CONFIRMED', $2, $3
       FROM vehicle v, account a WHERE v.id = $1 AND a.email = 'kh1@vehicleops.local' RETURNING id`, [vehicleId, start, end]);
  await ownerQuery(`INSERT INTO vehicle_schedule_hold (vehicle_id, rental_order_id, start_at, end_at, is_active) VALUES ($1, $2, $3, $4, true)`, [vehicleId, order!.id, start, end]);
}

const search = (query: object) => t.http().get('/api/v1/availability').query(query);
const names = (body: { items: { modelName: string }[] }) => body.items.map((i) => i.modelName).sort();

describe('GET /availability', () => {
  it('công khai; chỉ mẫu còn xe tại chi nhánh; hết thì gợi ý mẫu cùng loại và chi nhánh khác', async () => {
    const { q1, q3, vios, altis, car } = await setup();
    await car(altis, q1);
    await car(vios, q3);
    const res = await search({ branchId: q1, from: at(3), to: at(5), vehicleModelId: vios });
    expect(res.status).toBe(200);
    expect(names(res.body)).toEqual(['Altis']);
    expect(res.body.items[0]).toMatchObject({ available: true, dailyRate: 800000 });
    expect(res.body.suggestions).toEqual([{ vehicleModelId: altis, brand: 'Toyota', modelName: 'Altis', dailyRate: 800000 }]);
    expect(res.body.alternativeBranchIds).toEqual([]);
    const none = await search({ branchId: q1, from: at(3), to: at(5), vehicleType: 'MOPED' });
    expect(none.body).toMatchObject({ items: [], alternativeBranchIds: [] });
    // Gợi ý theo quy tắc không phụ thuộc chức năng AI.
    const gd = await bearer(t, 'gd1');
    const etag = (await t.http().get('/api/v1/policy-parameters/RP02_ENABLED').set('Authorization', gd)).headers.etag as string;
    expect((await t.http().put('/api/v1/policy-parameters/RP02_ENABLED').set('Authorization', gd).set('If-Match', etag).send({ value: 0 })).status).toBe(200);
    expect((await search({ branchId: q1, from: at(3), to: at(5), vehicleModelId: vios })).body.suggestions).toHaveLength(1);
  });

  it('tính đệm quay vòng ở cả hai phía; xe ngưng khai thác hoặc giấy tờ hết hạn trước ngày trả thì không tính', async () => {
    const { q1, q3, vios, car } = await setup();
    const vehicle = await car(vios, q1);
    await car(vios, q3);
    await hold(vehicle, at(3), at(5));
    const free = async (from: string, to: string) => names((await search({ branchId: q1, from, to })).body);
    expect(await free(at(5), at(6))).toEqual(['Vios']);
    expect(await free(at(5, -1), at(6))).toEqual([]);
    // Đệm mặc định 120 phút: lượt hỏi phải trả trước lượt giữ kế tiếp ít nhất chừng đó.
    expect(await free(at(1), at(3, -120))).toEqual(['Vios']);
    expect(await free(at(1), at(3, -119))).toEqual([]);
    expect((await search({ branchId: q1, from: at(3), to: at(5) })).body.alternativeBranchIds).toEqual([q3]);

    await ownerQuery(`UPDATE vehicle SET status = 'OUT_OF_SERVICE' WHERE id = $1`, [vehicle]);
    expect(await free(at(10), at(11))).toEqual([]);
    const expiry = at(12).slice(0, 10);
    await car(vios, q1, expiry);
    expect(await free(at(10), at(11))).toEqual(['Vios']);
    expect(await free(at(12), at(14))).toEqual([]);
  });

  it('tham số sai thì 400 theo trường', async () => {
    const q1 = await branch('Chi nhánh Quận 1');
    const errors = async (query: object) => (await search({ branchId: q1, from: at(1), to: at(2), ...query })).body.errors;
    expect(await errors({ from: '2020-01-01T10:00:00+07:00' })).toEqual([{ field: 'from', code: 'IN_PAST' }]);
    expect(await errors({ from: '2030-01-01T10:00:00' })).toEqual([{ field: 'from', code: 'INVALID_DATE' }]);
    expect(await errors({ to: at(1) })).toEqual([{ field: 'to', code: 'BEFORE_FROM' }]);
    expect(await errors({ branchId: '00000000-0000-4000-8000-000000000000' })).toEqual([{ field: 'branchId', code: 'INVALID_VALUE' }]);
  });
});

describe('POST /rental-orders/quote', () => {
  it('tính tiền theo giá đang hiệu lực; priceListVersion tăng khi có giá mới', async () => {
    const { rom, q1, vios } = await setup();
    const auth = await bearer(t, 'kh1');
    const quote = async () => t.http().post('/api/v1/rental-orders/quote').set('Authorization', auth).send({ vehicleModelId: vios, pickupBranchId: q1, pickupAt: at(3), returnAt: at(5, 120) });
    const res = await quote();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ days: 2, extraHours: 2, dailyRate: 800000, hourlyRate: 120000, rentalAmount: 1840000, depositAmount: 5000000, totalAmount: 6840000, returnBranchId: q1, priceListVersion: 2, oneWayFee: 0, holdMinutes: 15 });
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    await t.http().post('/api/v1/price-lists').set('Authorization', rom).send({ effectiveFrom: today, items: [{ vehicleModelId: vios, dailyRate: 900000, hourlyRate: 120000, depositAmount: 5000000 }] });
    const next = await quote();
    expect(next.body).toMatchObject({ dailyRate: 900000, priceListVersion: 4 });
    expect(next.body.priceListId).not.toBe(res.body.priceListId);
  });

  it('one-way: phụ phí theo ONE_WAY_FEE, mặc định 0, không tính khi trả tại chi nhánh nhận', async () => {
    const { q1, q3, vios } = await setup();
    const auth = await bearer(t, 'kh1');
    const quote = async (returnBranchId: string) => (await t.http().post('/api/v1/rental-orders/quote').set('Authorization', auth).send({ vehicleModelId: vios, pickupBranchId: q1, returnBranchId, pickupAt: at(3), returnAt: at(4) })).body;
    expect(await quote(q3)).toMatchObject({ returnBranchId: q3, oneWayFee: 0, totalAmount: 5800000 });
    const gd = await bearer(t, 'gd1');
    const etag = (await t.http().get('/api/v1/policy-parameters/ONE_WAY_FEE').set('Authorization', gd)).headers.etag as string;
    expect((await t.http().put('/api/v1/policy-parameters/ONE_WAY_FEE').set('Authorization', gd).set('If-Match', etag).send({ value: 200000 })).status).toBe(200);
    expect(await quote(q3)).toMatchObject({ oneWayFee: 200000, totalAmount: 6000000 });
    expect(await quote(q1)).toMatchObject({ oneWayFee: 0, totalAmount: 5800000 });
  });

  it('cần đăng nhập; NVVH chỉ báo giá chi nhánh mình; chi nhánh trả không hợp lệ và mẫu chưa có giá bị từ chối', async () => {
    const { rom, q1, vios } = await setup();
    const body = { vehicleModelId: vios, pickupBranchId: q1, pickupAt: at(3), returnAt: at(4) };
    const post = async (who: string, extra: object = {}) => t.http().post('/api/v1/rental-orders/quote').set('Authorization', await bearer(t, who)).send({ ...body, ...extra });
    expect((await t.http().post('/api/v1/rental-orders/quote').send(body)).status).toBe(401);
    expect((await post('rom1')).status).toBe(403);
    expect((await post('nvvh-q1')).status).toBe(200);
    expect((await post('nvvh-q3')).status).toBe(403);
    expect((await post('kh1', { returnBranchId: '00000000-0000-4000-8000-000000000000' })).body.errors).toEqual([{ field: 'returnBranchId', code: 'INVALID_VALUE' }]);
    expect((await post('kh1', { returnAt: at(3) })).body.errors).toEqual([{ field: 'returnAt', code: 'BEFORE_PICKUP' }]);
    const bare = (await t.http().post('/api/v1/vehicle-models').set('Authorization', rom).send({ brand: 'Kia', modelName: 'Morning', modelYear: 2024, vehicleType: 'CAR', energySource: 'GASOLINE', seatingCapacity: 5, engineCc: 998 })).body.id as string;
    expect((await post('kh1', { vehicleModelId: bare })).body.errors).toEqual([{ code: 'NOT_ELIGIBLE', target: 'vehicleModelId' }]);
  });
});

describe('POST /rental-orders (hàng đợi giữ lịch)', () => {
  it('khách đặt: đơn CONFIRMED có xe, hold kèm đệm, Price Snapshot, cọc PENDING, giữ chỗ P phút', async () => {
    const { q1, vios, car } = await setup();
    const vehicle = await car(vios, q1);
    const auth = await bearer(t, 'kh1');
    const res = await submit(auth, bodyFor(vios, q1, { priceListVersion: 2 }));
    expect(res.status).toBe(202);
    expect(res.headers.location).toBe(`/api/v1/reservation-requests/${res.body.requestId as string}`);
    const done = await result(auth, res.body.requestId);
    expect(done).toMatchObject({ status: 'SUCCEEDED', orderStatus: 'CONFIRMED' });
    const [row] = await ownerQuery(
      `SELECT o.vehicle_id, o.channel, (o.hold_expires_at - o.created_at) = interval '15 minutes' AS hold_p, (h.end_at - o.return_at) = interval '120 minutes' AS buffered,
              s.rental_amount::int AS rental, s.deposit_amount::int AS deposit, s.one_way_fee::int AS fee, s.policy_values->>'H' AS h, d.status AS deposit_status
         FROM rental_order o JOIN vehicle_schedule_hold h ON h.rental_order_id = o.id JOIN price_snapshot s ON s.rental_order_id = o.id JOIN deposit d ON d.rental_order_id = o.id
        WHERE o.id = $1`, [done.rentalOrderId]);
    expect(row).toEqual({ vehicle_id: vehicle, channel: 'ONLINE', hold_p: true, buffered: true, rental: 1600000, deposit: 5000000, fee: 0, h: '24', deposit_status: 'PENDING' });
    expect((await t.http().get(`/api/v1/reservation-requests/${res.body.requestId as string}`).set('Authorization', await bearer(t, 'kh2'))).status).toBe(403);
    expect(await ownerQuery(`SELECT 1 FROM audit_event WHERE entity_type = 'RentalOrder' AND entity_id = $1 AND to_state = 'CONFIRMED'`, [done.rentalOrderId])).toHaveLength(1);
  });

  it('xe đang bảo dưỡng không được phân bổ dù lịch trống', async () => {
    const { q1, vios, car } = await setup();
    const vehicle = await car(vios, q1);
    await ownerQuery(`UPDATE vehicle SET status = 'MAINTENANCE' WHERE id = $1`, [vehicle]);
    const auth = await bearer(t, 'kh1');
    const request = await submit(auth, bodyFor(vios, q1));
    expect(await result(auth, request.body.requestId)).toMatchObject({ status: 'REJECTED', reason: 'NO_VEHICLE_AVAILABLE' });
    expect(names((await search({ branchId: q1, from: at(3), to: at(5) })).body)).toEqual([]);
    expect(await ownerQuery('SELECT 1 FROM vehicle_schedule_hold WHERE vehicle_id = $1', [vehicle])).toEqual([]);
  });

  it('T-01, T-02: nhiều yêu cầu song song cho một xe thì đúng một thành công, gửi lần lượt thì yêu cầu trước thắng; cùng khóa không tạo hai yêu cầu', async () => {
    const { q1, vios, altis, car } = await setup();
    await car(vios, q1);
    await car(altis, q1);
    const auth = await bearer(t, 'kh1');
    const accepted = await Promise.all(Array.from({ length: 8 }, () => submit(auth, bodyFor(vios, q1))));
    expect(accepted.map((r) => r.status)).toEqual(Array(8).fill(202));
    const results = await Promise.all(accepted.map((r) => result(auth, r.body.requestId)));
    expect(results.filter((r) => r.status === 'SUCCEEDED')).toHaveLength(1);
    for (const rejected of results.filter((r) => r.status === 'REJECTED')) {
      expect(rejected).toMatchObject({ reason: 'NO_VEHICLE_AVAILABLE', suggestions: [{ vehicleModelId: altis, modelName: 'Altis' }] });
      expect(rejected.rentalOrderId).toBeUndefined();
    }
    expect(await ownerQuery(`SELECT 1 FROM vehicle_schedule_hold WHERE is_active`)).toHaveLength(1);
    expect(await ownerQuery(`SELECT 1 FROM rental_order`)).toHaveLength(1);

    // Gửi lần lượt thì yêu cầu đến trước thắng.
    const later = { pickupAt: at(10), returnAt: at(11) };
    const early = await submit(auth, bodyFor(vios, q1, later));
    const late = await submit(auth, bodyFor(vios, q1, later));
    expect((await result(auth, late.body.requestId)).status).toBe('REJECTED');
    expect((await result(auth, early.body.requestId)).status).toBe('SUCCEEDED');

    const once = await submit(auth, bodyFor(altis, q1), 'same-key');
    const again = await submit(auth, bodyFor(altis, q1), 'same-key');
    expect(again.body.requestId).toBe(once.body.requestId);
    expect((await t.http().post('/api/v1/rental-orders').set('Authorization', auth).send(bodyFor(altis, q1))).status).toBe(400);
  });

  it('NVVH đặt hộ ở quầy không có hạn giữ chỗ; giá đổi và thiếu đồng ý bị chặn ngay', async () => {
    const { q1, vios, car } = await setup();
    await car(vios, q1);
    const staff = await bearer(t, 'nvvh-q1');
    expect((await submit(staff, bodyFor(vios, q1))).body.errors).toEqual([{ field: 'customerId', code: 'REQUIRED' }]);
    expect((await submit(await bearer(t, 'nvvh-q3'), bodyFor(vios, q1, { customerId: await customerId('kh1') }))).status).toBe(403);
    expect((await submit(staff, bodyFor(vios, q1, { customerId: await customerId('kh1'), priceListVersion: 1 }))).body.errors).toEqual([{ code: 'PRICE_CHANGED', target: 'priceListVersion' }]);
    const [walkIn] = await ownerQuery<{ id: string }>(`
      WITH a AS (INSERT INTO account (phone, full_name, status) VALUES ('0988777666', 'Khách tại quầy', 'ACTIVE') RETURNING id)
      INSERT INTO customer_account (account_id) SELECT id FROM a RETURNING account_id AS id`);
    expect((await submit(staff, bodyFor(vios, q1, { customerId: walkIn!.id }))).body.errors).toEqual([{ code: 'CONSENT_REQUIRED', target: 'consents' }]);

    const res = await submit(staff, bodyFor(vios, q1, { customerId: await customerId('kh1') }));
    const done = await result(staff, res.body.requestId);
    expect(done.orderStatus).toBe('CONFIRMED');
    const [row] = await ownerQuery(`SELECT channel, hold_expires_at, created_by_staff_id IS NOT NULL AS by_staff FROM rental_order WHERE id = $1`, [done.rentalOrderId]);
    expect(row).toEqual({ channel: 'COUNTER', hold_expires_at: null, by_staff: true });
    expect((await t.http().get(`/api/v1/reservation-requests/${res.body.requestId as string}`).set('Authorization', await bearer(t, 'kh1'))).status).toBe(200);
  });

  it('R01: rủi ro vượt ngưỡng thì chờ duyệt, không giữ xe, không tạo cọc; khách không thấy điểm', async () => {
    const { q1, vios, car } = await setup();
    const vehicle = await car(vios, q1);
    await settledRental(vehicle, 'kh1');
    await setParameter('THETA', 10);
    const auth = await bearer(t, 'kh1');
    const done = await result(auth, (await submit(auth, bodyFor(vios, q1))).body.requestId);
    expect(done).toEqual({ requestId: done.requestId, status: 'SUCCEEDED', rentalOrderId: done.rentalOrderId, orderStatus: 'PENDING_APPROVAL' });
    expect(await ownerQuery(`SELECT 1 FROM vehicle_schedule_hold`)).toHaveLength(0);
    expect(await ownerQuery(`SELECT 1 FROM deposit`)).toHaveLength(0);
    expect(await ownerQuery(`SELECT score::int AS score, method FROM risk_score`)).toEqual([{ score: 15, method: 'BONUS_MALUS' }]);
  });

  it('T-34: vi phạm giao thông đã đóng có khoản phí tính vào đúng lượt của đơn; phí 0 thì không tính', async () => {
    const { q1, vios, car } = await setup();
    const vehicle = await car(vios, q1);
    const kh = await customerId('kh1');
    const finished = async (returnedDaysAgo: number) => (await ownerQuery<{ id: string }>(
      `INSERT INTO rental_order (customer_id, model_id, vehicle_id, pickup_branch_id, return_branch_id, channel, status, pickup_at, return_at, actual_pickup_at, actual_return_at)
       SELECT $2, v.model_id, v.id, v.managing_branch_id, v.managing_branch_id, 'ONLINE', 'SETTLED', now() - ($3 + 1) * interval '1 day', now() - $3 * interval '1 day',
              now() - ($3 + 1) * interval '1 day', now() - $3 * interval '1 day' FROM vehicle v WHERE v.id = $1 RETURNING id`, [vehicle, kh, returnedDaysAgo]))[0]!.id;
    const violation = async (orderId: string, amount: number) => {
      const [incident] = await ownerQuery<{ id: string }>(
        `INSERT INTO incident (branch_id, vehicle_id, rental_order_id, incident_type, source, severity, priority, status, description, occurred_at, closed_at)
         VALUES ($1, $2, $3, 'TRAFFIC_VIOLATION', 'SYSTEM', 'LOW', 'LOW', 'CLOSED', 'x', now(), now()) RETURNING id`, [q1, vehicle, orderId]);
      await ownerQuery(`INSERT INTO order_charge (rental_order_id, incident_id, charge_type, amount, status) VALUES ($1, $2, 'INCIDENT', $3, 'CONFIRMED')`, [orderId, incident!.id, amount]);
    };
    const risk = t.app.get(RiskService);
    const first = await finished(30);
    await finished(20);
    expect(await risk.score(kh)).toBe(10);
    await violation(first, 0);
    expect(await risk.score(kh)).toBe(10);
    // Sự cố đóng sau lượt kế tiếp vẫn thuộc lượt đầu: 20 + 20 - 5.
    await violation(first, 500000);
    expect(await risk.score(kh)).toBe(35);
  });

  it('lỗi hạ tầng kéo dài: yêu cầu bị từ chối sau các lần thử, khóa mẫu xe không bị chặn', async () => {
    const { q1, vios, car } = await setup();
    await car(vios, q1);
    const auth = await bearer(t, 'kh1');
    await ownerQuery(`CREATE FUNCTION trg_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'hỏng giả'; END $$`);
    await ownerQuery(`CREATE TRIGGER trg_test_fail BEFORE INSERT ON rental_order FOR EACH ROW EXECUTE FUNCTION trg_test_fail()`);
    try {
      expect(await result(auth, (await submit(auth, bodyFor(vios, q1))).body.requestId)).toMatchObject({ status: 'REJECTED', reason: 'SYSTEM_ERROR' });
    } finally {
      await ownerQuery(`DROP FUNCTION trg_test_fail() CASCADE`);
    }
    expect((await result(auth, (await submit(auth, bodyFor(vios, q1))).body.requestId)).status).toBe('SUCCEEDED');
  });
});
