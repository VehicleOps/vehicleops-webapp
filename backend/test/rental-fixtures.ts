import { expect } from 'vitest';
import { bearer, ownerQuery, type Started } from './helpers';

const DAY = 86400_000;
// Giờ tròn trong tương lai, ghi theo ISO có múi giờ.
export const at = (days: number, minutes = 0) => new Date(Math.ceil(Date.now() / DAY) * DAY + days * DAY + minutes * 60_000).toISOString();
export const branch = async (name: string) => (await ownerQuery<{ id: string }>(`SELECT id FROM branch WHERE name = $1`, [name]))[0]!.id;
export const customerId = async (token: string) => (await ownerQuery<{ id: string }>(`SELECT id FROM account WHERE email = $1`, [`${token}@vehicleops.local`]))[0]!.id;
export const bodyFor = (modelId: string, branchId: string, extra: object = {}) => ({ vehicleModelId: modelId, pickupBranchId: branchId, pickupAt: at(3), returnAt: at(5), ...extra });

let key = 0;

export function rentalApi(app: () => Started) {
  const http = () => app().http();

  async function setup(depositAmount = 5000000) {
    const rom = await bearer(app(), 'rom1');
    const q1 = await branch('Chi nhánh Quận 1');
    const q3 = await branch('Chi nhánh Quận 3');
    const model = async (modelName: string) =>
      (await http().post('/api/v1/vehicle-models').set('Authorization', rom).send({ brand: 'Toyota', modelName, modelYear: 2024, vehicleType: 'CAR', energySource: 'GASOLINE', seatingCapacity: 5, engineCc: 1496, dailyRate: 800000, hourlyRate: 120000, depositAmount })).body.id as string;
    let n = 0;
    const car = async (modelId: string, branchId: string, insuredUntil = '2030-01-01') => {
      n += 1;
      const id = (await http().post('/api/v1/vehicles').set('Authorization', rom).send({ modelId, branchId, plate: `51A-000.0${n}`, vin: `RLHPC0420NY00000${n}` })).body.id as string;
      for (const d of [{ docType: 'REGISTRATION' }, { docType: 'TECHNICAL_INSPECTION', validUntil: '2030-01-01' }, { docType: 'LIABILITY_INSURANCE', validUntil: insuredUntil }]) {
        await http().post(`/api/v1/vehicles/${id}/documents`).set('Authorization', rom).send({ ...d, docNumber: 'x' });
      }
      expect((await http().post(`/api/v1/vehicles/${id}/activate`).set('Authorization', rom).set('If-Match', '"v1"')).status).toBe(200);
      return id;
    };
    const vios = await model('Vios');
    const altis = await model('Altis');
    return { rom, q1, q3, vios, altis, car };
  }

  const submit = (auth: string, body: object, idempotencyKey = `k-${++key}`) =>
    http().post('/api/v1/rental-orders').set('Authorization', auth).set('Idempotency-Key', idempotencyKey).send(body);

  const result = async (auth: string, requestId: string) => {
    const get = () => http().get(`/api/v1/reservation-requests/${requestId}`).set('Authorization', auth);
    await expect.poll(async () => (await get()).body.status, { timeout: 20_000 }).not.toBe('QUEUED');
    return (await get()).body;
  };

  const book = async (auth: string, body: object) => {
    const done = await result(auth, (await submit(auth, body)).body.requestId);
    expect(done.status).toBe('SUCCEEDED');
    return done.rentalOrderId as string;
  };

  const setParameter = async (name: string, value: number) => {
    const gd = await bearer(app(), 'gd1');
    const etag = (await http().get(`/api/v1/policy-parameters/${name}`).set('Authorization', gd)).headers.etag as string;
    expect((await http().put(`/api/v1/policy-parameters/${name}`).set('Authorization', gd).set('If-Match', etag).send({ value })).status).toBe(200);
  };

  // Một lượt thuê đã tất toán; với θ = 10 thì điểm 15 đủ để đơn sau chờ duyệt.
  const settledRental = async (vehicleId: string, token: string) => {
    await ownerQuery(
      `INSERT INTO rental_order (customer_id, model_id, vehicle_id, pickup_branch_id, return_branch_id, channel, status, pickup_at, return_at)
       SELECT $2, v.model_id, v.id, v.managing_branch_id, v.managing_branch_id, 'ONLINE', 'SETTLED', now() - interval '9 days', now() - interval '8 days'
         FROM vehicle v WHERE v.id = $1`, [vehicleId, await customerId(token)]);
  };

  return { setup, submit, result, book, setParameter, settledRental };
}
