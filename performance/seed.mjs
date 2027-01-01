import { randomUUID } from 'node:crypto';
import { writeFile, mkdir } from 'node:fs/promises';

const baseUrl = new URL(process.env.K6_BASE_URL || 'http://127.0.0.1:3000');
const password = process.env.K6_DEMO_PASSWORD;
if (process.env.K6_FIXTURE_WRITE !== '1' || !['127.0.0.1', 'localhost', '[::1]'].includes(baseUrl.hostname) || !password) {
  throw new Error('Use a dedicated local test database, K6_FIXTURE_WRITE=1 and K6_DEMO_PASSWORD.');
}

async function request(method, path, { token, body, headers, expected = 200 } = {}) {
  const response = await fetch(new URL(`/api/v1${path}`, baseUrl), {
    method,
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== expected) throw new Error(`${method} ${path} returned HTTP ${response.status}, expected ${expected}`);
  return response.json();
}

async function login(account) {
  const { accessToken } = await request('POST', '/auth/login', {
    body: { identifier: `${account}@vehicleops.local`, password },
  });
  if (!accessToken) throw new Error(`Missing session for ${account}`);
  return accessToken;
}

const branches = (await request('GET', '/branches?pageSize=100')).items;
const branchIds = ['0281000001', '0281000003'].map((phone) => branches.find((b) => b.phone === phone && b.status === 'ACTIVE')?.id);
if (branchIds.some((id) => !id)) throw new Error('Run seed:dev on the dedicated test database first.');

const romToken = await login('rom1');
const customerToken = await login('kh1');
const existing = await request('GET', '/vehicles?pageSize=1', { token: romToken });
if (existing.items.length) throw new Error('Use an empty fleet on the dedicated test database.');

const models = [];
for (let index = 0; index < 7; index += 1) {
  models.push(await request('POST', '/vehicle-models', {
    token: romToken, expected: 201,
    body: {
      brand: 'K6', modelName: index === 6 ? 'Last Vehicle' : `Load ${index + 1}`,
      modelYear: 2024, vehicleType: 'CAR', energySource: 'GASOLINE',
      seatingCapacity: 5, engineCc: 1496, dailyRate: 800000, hourlyRate: 120000, depositAmount: 5000000,
    },
  }));
}

const expiry = new Date();
expiry.setUTCFullYear(expiry.getUTCFullYear() + 2);
const validUntil = expiry.toISOString().slice(0, 10);
const vehicles = [];
for (let index = 0; index < 100; index += 1) {
  const modelId = models[index === 99 ? 6 : index % 6].id;
  const branchId = branchIds[index === 99 ? 0 : Math.floor(index / 6) % branchIds.length];
  const plate = `51A-900.${String(index).padStart(2, '0')}`;
  const vehicle = await request('POST', '/vehicles', {
    token: romToken, expected: 201,
    body: { modelId, branchId, plate, vin: `K6PT${String(index).padStart(13, '0')}` },
  });
  for (const docType of ['REGISTRATION', 'TECHNICAL_INSPECTION', 'LIABILITY_INSURANCE']) {
    await request('POST', `/vehicles/${vehicle.id}/documents`, {
      token: romToken, expected: 201,
      body: { docType, docNumber: plate, ...(docType !== 'REGISTRATION' && { validUntil }) },
    });
  }
  await request('POST', `/vehicles/${vehicle.id}/activate`, {
    token: romToken, headers: { 'If-Match': vehicle.etag },
  });
  vehicles.push({ id: vehicle.id, branchId, modelId });
}

const dayMs = 86_400_000;
const pickupAt = new Date(Date.now() + 2 * dayMs).toISOString();
const returnAt = new Date(Date.now() + 3 * dayMs).toISOString();
for (const [index, model] of models.slice(0, 6).entries()) {
  const { requestId } = await request('POST', '/rental-orders', {
    token: customerToken, expected: 202, headers: { 'Idempotency-Key': randomUUID() },
    body: { vehicleModelId: model.id, pickupBranchId: branchIds[index % branchIds.length], pickupAt, returnAt },
  });
  for (let attempt = 0; ; attempt += 1) {
    const { status } = await request('GET', `/reservation-requests/${requestId}`, { token: customerToken });
    if (status === 'SUCCEEDED') break;
    if (status !== 'QUEUED' || attempt === 19) throw new Error(`Cannot prepare hold for model ${index + 1}: ${status}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

const results = new URL('./results/', import.meta.url);
await mkdir(results, { recursive: true });
await writeFile(new URL('fixture.json', results), JSON.stringify({ vehicles, raceVehicle: vehicles.at(-1) }, null, 2));
console.log('Created 100 test vehicles in 2 branches, 6 temporary holds and results/fixture.json.');
