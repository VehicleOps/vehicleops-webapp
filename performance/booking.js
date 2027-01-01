import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter, Trend } from 'k6/metrics';

const fixture = JSON.parse(open('./results/fixture.json'));
const baseUrl = (__ENV.K6_BASE_URL || '').replace(/\/+$/, '');
const tokens = [__ENV.K6_CUSTOMER_TOKEN, __ENV.K6_CUSTOMER_TOKEN_2].filter(Boolean);
const profile = __ENV.BOOKING_PROFILE || 'race';
const fastPoll = __ENV.BOOKING_POLL_MS === '250';
const trace = __ENV.BOOKING_TRACE === '1';
if (__ENV.BOOKING_POLL_MS && (!fastPoll || profile !== 'flow')) {
  throw new Error('Only the flow experiment supports BOOKING_POLL_MS=250. Omit it to follow Retry-After.');
}
const requests = Number(__ENV.BOOKING_REQUESTS ?? (profile === 'race' ? 50 : 10));
const offset = Number(__ENV.BOOKING_DAY_OFFSET ?? (profile === 'race' ? 7 : 10));
const targets = [...new Map(fixture.vehicles
  .filter(({ id }) => id !== fixture.raceVehicle.id)
  .map((vehicle) => [`${vehicle.branchId}:${vehicle.modelId}`, vehicle])).values()];

if (!['race', 'flow'].includes(profile) || !Number.isInteger(requests) || requests < 2
  || requests > (profile === 'race' ? 50 : targets.length) || !Number.isInteger(offset) || offset < 4) {
  throw new Error('Invalid booking profile, request count or pickup day offset');
}
if (__ENV.K6_ALLOW_BOOKING !== '1' || !/^https?:\/\/(?:localhost|127\.0\.0\.1|host\.docker\.internal)(?::\d+)?$/.test(baseUrl) || !tokens.length) {
  throw new Error('Booking requires a dedicated local backend, K6_ALLOW_BOOKING=1 and K6_CUSTOMER_TOKEN');
}

const successful = new Counter('booking_succeeded');
const unavailable = new Counter('booking_no_vehicle');
const elapsed = new Trend('booking_end_to_end_ms', true);
const expectedSuccesses = profile === 'race' ? 1 : requests;
const expectedUnavailable = requests - expectedSuccesses;

export const options = {
  scenarios: {
    [profile]: { executor: 'per-vu-iterations', vus: requests, iterations: 1, maxDuration: '1m' },
  },
  maxRedirects: 0,
  systemTags: ['scenario', 'name', 'method', 'status', 'expected_response', 'check', 'error_code'],
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
    iterations: [`count==${requests}`],
    booking_succeeded: [`count==${expectedSuccesses}`],
    booking_no_vehicle: [`count==${expectedUnavailable}`],
    booking_end_to_end_ms: profile === 'flow' ? ['p(95)<=2000'] : [],
  },
};

export function setup() {
  const dayMs = 86_400_000;
  const pickupAt = new Date(Math.ceil(Date.now() / dayMs) * dayMs + offset * dayMs);
  const returnAt = new Date(pickupAt.getTime() + dayMs);
  if (profile === 'race') {
    const { branchId, modelId } = fixture.raceVehicle;
    const url = `${baseUrl}/api/v1/availability?branchId=${branchId}&vehicleModelId=${modelId}&from=${encodeURIComponent(pickupAt.toISOString())}&to=${encodeURIComponent(returnAt.toISOString())}`;
    const response = http.get(url, { timeout: '5s' });
    if (response.status !== 200 || !response.json('items')?.some(({ id }) => id === modelId)) {
      fail('The fixture vehicle is unavailable. Use a fresh fixture or change BOOKING_DAY_OFFSET.');
    }
  }
  return { pickupAt: pickupAt.toISOString(), returnAt: returnAt.toISOString(), startAt: Date.now() + 3000 };
}

export default function ({ pickupAt, returnAt, startAt }) {
  const index = exec.scenario.iterationInTest;
  const { branchId, modelId } = profile === 'race' ? fixture.raceVehicle : targets[index];
  const headers = { Authorization: `Bearer ${tokens[index % tokens.length]}` };
  const waitSeconds = (startAt - Date.now()) / 1000;
  if (waitSeconds > 0) sleep(waitSeconds);
  const start = Date.now();
  const submitted = http.post(`${baseUrl}/api/v1/rental-orders`, JSON.stringify({
    vehicleModelId: modelId, pickupBranchId: branchId, pickupAt, returnAt,
  }), {
    headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': `k6-${startAt}-${index}` },
    tags: { name: '/api/v1/rental-orders' }, timeout: '5s', responseCallback: http.expectedStatuses(202),
  });
  const requestId = submitted.status === 202 ? submitted.json('requestId') : null;
  if (!check(requestId, { 'booking accepted with request id': (id) => typeof id === 'string' && id.length > 0 })) return;

  const location = `${baseUrl}/api/v1/reservation-requests/${encodeURIComponent(requestId)}`;
  const acceptedAt = Date.now();
  const polls = [];
  let pollSeconds = Number(submitted.headers['Retry-After']) || 1;
  while (Date.now() - start < 40_000) {
    sleep(fastPoll ? 0.25 : pollSeconds);
    const sentAt = Date.now();
    const response = http.get(location, {
      headers, tags: { name: '/api/v1/reservation-requests/{id}' }, timeout: '5s', responseCallback: http.expectedStatuses(200),
    });
    const receivedAt = Date.now();
    if (!check(response, { 'booking poll returns 200': ({ status }) => status === 200 })) return;
    const result = response.json();
    if (trace) polls.push({ sentAt, receivedAt, status: result.status });
    if (result.status === 'QUEUED') {
      pollSeconds = Number(response.headers['Retry-After']) || pollSeconds;
      continue;
    }

    const won = result.status === 'SUCCEEDED' && result.orderStatus === 'CONFIRMED' && Boolean(result.rentalOrderId);
    const soldOut = result.status === 'REJECTED' && result.reason === 'NO_VEHICLE_AVAILABLE' && !result.rentalOrderId;
    successful.add(Number(won));
    unavailable.add(Number(soldOut));
    elapsed.add(receivedAt - start);
    if (trace) console.log(JSON.stringify({ requestId, start, acceptedAt, polls }));
    check(result, { 'booking reaches the expected terminal outcome': () => won || (profile === 'race' && soldOut) });
    return;
  }
  check(false, { 'booking completed before polling timeout': (completed) => completed });
}
