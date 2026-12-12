import { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let db: Client;
beforeAll(async () => {
  db = new Client({ connectionString: process.env.TEST_DATABASE_URL_MIGRATE });
  await db.connect();
});
afterAll(() => db.end());
beforeEach(() => db.query('BEGIN'));
afterEach(() => db.query('ROLLBACK'));

const one = async <T extends object = Record<string, never>>(sql: string, values: unknown[] = []): Promise<T> => (await db.query(sql, values)).rows[0] as T;
const id = async (sql: string, values: unknown[] = []): Promise<string> => (await one<{ id: string }>(`${sql} RETURNING id`, values)).id;

// Lệnh bị trigger từ chối làm hỏng giao dịch; savepoint để test chạy tiếp được.
async function rejected(sql: string, values: unknown[] = []): Promise<string> {
  await db.query('SAVEPOINT s');
  const message = await db.query(sql, values).then(
    () => 'không bị từ chối',
    (e: Error) => e.message,
  );
  await db.query('ROLLBACK TO SAVEPOINT s');
  return message;
}

let phone = 990000001;
const account = (email: string | null, password: string | null) =>
  id(`INSERT INTO account (email, phone, password_hash, full_name, status) VALUES ($1, $2, $3, 'Thử trigger', 'ACTIVE')`, [email, `0${phone++}`, password]);

async function car() {
  const branch = await id(`INSERT INTO branch (name, address, phone) VALUES ('CN trigger', 'x', '0990000000')`);
  const model = await id(
    `INSERT INTO vehicle_model (brand, model_name, model_year, vehicle_type, energy_source, seating_capacity, engine_cc) VALUES ('T', 'Trigger', 2025, 'CAR', 'GASOLINE', 5, 1500)`,
  );
  const vehicle = await id(
    `INSERT INTO vehicle (vin, plate_number, status, odometer, commissioned_at, managing_branch_id, model_id) VALUES ('TRG-VIN', 'TRG-1', 'OUT_OF_SERVICE', 1000, current_date, $1, $2)`,
    [branch, model],
  );
  return { branch, model, vehicle };
}

const addDoc = (vehicle: string, type: string, validDays: number) =>
  db.query(`INSERT INTO vehicle_document (vehicle_id, doc_type, doc_number, valid_until) VALUES ($1, $2, 'x', current_date + $3::int)`, [vehicle, type, validDays]);

async function carWithDocs() {
  const c = await car();
  for (const type of ['REGISTRATION', 'TECHNICAL_INSPECTION', 'LIABILITY_INSURANCE']) await addDoc(c.vehicle, type, 10);
  return c;
}

async function order(c: { branch: string; model: string; vehicle: string }) {
  const customer = await account(null, null);
  await db.query(`INSERT INTO customer_account (account_id) VALUES ($1)`, [customer]);
  return id(
    `INSERT INTO rental_order (customer_id, model_id, vehicle_id, pickup_branch_id, return_branch_id, channel, status, pickup_at, return_at)
     VALUES ($1, $2, $3, $4, $4, 'COUNTER', 'CONFIRMED', now() + interval '1 day', now() + interval '2 days')`,
    [customer, c.model, c.vehicle, c.branch],
  );
}

describe('giấy tờ và kích hoạt xe (D-29)', () => {
  it('bản cũ hết hạn không chặn, thiếu đăng kiểm của ô tô thì chặn; activated_at chỉ gán lần đầu', async () => {
    const c = await car();
    await addDoc(c.vehicle, 'REGISTRATION', 10);
    await addDoc(c.vehicle, 'LIABILITY_INSURANCE', -1);
    await addDoc(c.vehicle, 'LIABILITY_INSURANCE', 10);
    expect(await rejected(`UPDATE vehicle SET status = 'AVAILABLE' WHERE id = $1`, [c.vehicle])).toContain('giấy tờ');

    await addDoc(c.vehicle, 'TECHNICAL_INSPECTION', 10);
    await db.query(`UPDATE vehicle SET status = 'AVAILABLE' WHERE id = $1`, [c.vehicle]);
    const sql = 'SELECT activated_at::text AS at FROM vehicle WHERE id = $1';
    const first = await one<{ at: string }>(sql, [c.vehicle]);
    expect(first.at).not.toBeNull();

    await db.query(`UPDATE vehicle SET activated_at = '2020-01-01' WHERE id = $1`, [c.vehicle]);
    await db.query(`UPDATE vehicle SET status = 'OUT_OF_SERVICE' WHERE id = $1`, [c.vehicle]);
    await db.query(`UPDATE vehicle SET status = 'AVAILABLE' WHERE id = $1`, [c.vehicle]);
    expect((await one<{ at: string }>(sql, [c.vehicle])).at).toContain('2020-01-01');
  });

  it('gia hạn qua ngày hết hạn giấy tờ bị chặn (C6)', async () => {
    const rental = await order(await carWithDocs());
    expect(await rejected(`UPDATE rental_order SET return_at = now() + interval '20 days' WHERE id = $1`, [rental])).toContain('C6');
  });
});

describe('tự tăng version (D-27)', () => {
  it('tăng khi dòng bị sửa mà không tự tăng, không tăng hai lần khi ứng dụng đã tăng', async () => {
    const rental = await order(await carWithDocs());
    const version = async () => (await one<{ version: number }>('SELECT version FROM rental_order WHERE id = $1', [rental])).version;
    const start = await version();
    await db.query(`UPDATE rental_order SET return_at = return_at + interval '1 hour' WHERE id = $1`, [rental]);
    expect(await version()).toBe(start + 1);
    await db.query(`UPDATE rental_order SET cancel_reason = 'x', version = version + 1 WHERE id = $1`, [rental]);
    expect(await version()).toBe(start + 2);
    await db.query(`UPDATE rental_order SET cancel_reason = 'x' WHERE id = $1`, [rental]);
    expect(await version()).toBe(start + 2);
  });
});

describe('ODO khi hoàn thành bảo dưỡng', () => {
  it('không nhỏ hơn ODO hiện tại và cập nhật ODO, version của xe', async () => {
    const c = await car();
    const staff = await account('trigger-staff@vehicleops.local', 'x');
    await db.query(`INSERT INTO staff_account (account_id, staff_code) VALUES ($1, 'NV-TRG')`, [staff]);
    const maintenance = await id(`INSERT INTO maintenance_order (vehicle_id, created_by_staff_id, reason, mode, status) VALUES ($1, $2, 'x', 'INTERNAL', 'IN_PROGRESS')`, [c.vehicle, staff]);
    const complete = `UPDATE maintenance_order SET status = 'COMPLETED', completed_at = now(), completed_odometer = $2 WHERE id = $1`;
    expect(await rejected(complete, [maintenance, 999])).toContain('ODO');
    await db.query(complete, [maintenance, 1500]);
    expect(await one('SELECT odometer, version FROM vehicle WHERE id = $1', [c.vehicle])).toEqual({ odometer: 1500, version: 2 });
  });
});

describe('tài khoản và bảng kỹ thuật', () => {
  it('nhân viên bắt buộc có email và mật khẩu; khách thì không', async () => {
    const walkIn = await account(null, null);
    await db.query(`INSERT INTO customer_account (account_id) VALUES ($1)`, [walkIn]);
    expect(await rejected(`INSERT INTO staff_account (account_id, staff_code) VALUES ($1, 'NV-TRG')`, [walkIn])).toContain('email');

    const staff = await account('trigger-staff@vehicleops.local', 'x');
    await db.query(`INSERT INTO staff_account (account_id, staff_code) VALUES ($1, 'NV-TRG')`, [staff]);
    expect(await rejected(`UPDATE account SET password_hash = NULL WHERE id = $1`, [staff])).toContain('password_hash');
  });

  it('phiên thay thế phải cùng họ token; domain_event chỉ thêm mới', async () => {
    const owner = await account('trigger-s@vehicleops.local', 'x');
    const session = (hash: string) =>
      id(`INSERT INTO refresh_session (account_id, family_id, token_hash, aud, expires_at) VALUES ($1, gen_random_uuid(), $2, 'customer', now() + interval '1 day')`, [owner, hash]);
    const [a, b] = [await session('trg-a'), await session('trg-b')];
    expect(await rejected('UPDATE refresh_session SET replaced_by = $2 WHERE id = $1', [a, b])).toContain('family_id');

    await db.query(`INSERT INTO domain_event (event_type, aggregate_type, aggregate_id, payload) VALUES ('entity.updated', 'Vehicle', 'x', '{}')`);
    expect(await rejected(`UPDATE domain_event SET event_type = 'y'`)).not.toBe('không bị từ chối');
  });
});

describe('cột bổ sung của bảng kỹ thuật', () => {
  it('yêu cầu duyệt, gia hạn trỏ đơn đích và lặp lại được trên cùng một đơn; chỉ CREATE ghi đơn kết quả', async () => {
    const c = await carWithDocs();
    const rental = await order(c);
    const customer = (await one<{ customer_id: string }>('SELECT customer_id FROM rental_order WHERE id = $1', [rental])).customer_id;
    const insert = `INSERT INTO reservation_request (customer_id, model_id, pickup_branch_id, return_branch_id, pickup_at, return_at, created_by_account_id, kind, status, target_order_id, rental_order_id)
      VALUES ($1, $2, $3, $3, now(), now() + interval '1 day', $1, $4, $5, $6, $7)`;
    const values = (kind: string, status: string, target: string | null, result: string | null) => [customer, c.model, c.branch, kind, status, target, result];
    await db.query(insert, values('EXTEND', 'SUCCEEDED', rental, null));
    await db.query(insert, values('EXTEND', 'SUCCEEDED', rental, null));
    await db.query(insert, values('CREATE', 'SUCCEEDED', null, rental));
    expect(await rejected(insert, values('EXTEND', 'QUEUED', null, null))).toContain('ck_reservation_request_target');
    expect(await rejected(insert, values('APPROVE', 'SUCCEEDED', rental, rental))).toContain('ck_reservation_request_result');
    expect(await rejected(insert, values('CANCEL', 'QUEUED', rental, null))).toContain('ck_reservation_request_kind');
  });

  it('tệp chờ tải lên chưa có checksum; chuyển trạng thái thì bắt buộc có', async () => {
    const file = await one<{ id: string; status: string }>(
      `INSERT INTO stored_file (object_key, purpose, content_type, size_bytes) VALUES ('INSPECTION_PHOTO/trg', 'INSPECTION_PHOTO', 'image/jpeg', 1) RETURNING id, status`,
    );
    expect(file.status).toBe('PENDING_UPLOAD');
    expect(await rejected(`UPDATE stored_file SET status = 'ATTACHED' WHERE id = $1`, [file.id])).toContain('ck_stored_file_checksum');
    await db.query(`UPDATE stored_file SET status = 'ATTACHED', checksum = 'x' WHERE id = $1`, [file.id]);
    expect(await rejected(`UPDATE stored_file SET purpose = 'UNKNOWN' WHERE id = $1`, [file.id])).toContain('ck_stored_file_purpose');
  });
});
