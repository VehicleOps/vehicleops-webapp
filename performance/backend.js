import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';

const baseUrl = (__ENV.K6_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const api = '/api/v1';
const profile = __ENV.PROFILE || 'smoke';
const token = __ENV.K6_ACCESS_TOKEN;
const vehicleId = __ENV.K6_VEHICLE_ID;
const vus = Number(__ENV.LOAD_VUS ?? 10);
const p95Ms = Number(__ENV.P95_MS ?? 2000);
const dayMs = 86_400_000;
const useFixture = profile === 'nfr' || __ENV.K6_USE_FIXTURE === '1';
const fixture = useFixture ? JSON.parse(open('./results/fixture.json')) : null;

if (!['smoke', 'load', 'nfr', 'stress', 'soak'].includes(profile)) throw new Error('Unknown PROFILE');
if (!Number.isSafeInteger(vus) || vus < 1) throw new Error('LOAD_VUS must be a positive integer');
if (!Number.isSafeInteger(p95Ms) || p95Ms < 1) throw new Error('P95_MS must be a positive integer');
if (profile === 'nfr' && !token) throw new Error('PROFILE=nfr requires K6_ACCESS_TOKEN');
if (!useFixture && Boolean(token) !== Boolean(vehicleId)) {
  throw new Error('Set both K6_ACCESS_TOKEN and K6_VEHICLE_ID for the vehicle endpoints');
}
if (useFixture && fixture.vehicles.length !== 100) throw new Error('The fixture must contain 100 vehicles');
if (profile === 'soak' && token) throw new Error('Run soak on the public endpoints to avoid token expiry');

const endpoints = {
  branches: `${api}/branches`,
  models: `${api}/vehicle-models`,
  availability: `${api}/availability`,
  vehicle: `${api}/vehicles/{id}`,
  timeline: `${api}/vehicles/{id}/timeline`,
};
const measuredEndpoints = [endpoints.branches, endpoints.models, endpoints.availability];
if (token) measuredEndpoints.push(endpoints.vehicle, endpoints.timeline);

const durations = { load: '2m', nfr: '10m', soak: '1h' };
const warmupDuration = __ENV.WARMUP_DURATION || '30s';

function workload() {
  if (profile === 'smoke') {
    return { smoke: { executor: 'shared-iterations', vus: 1, iterations: 1, maxDuration: '35s' } };
  }
  if (profile === 'stress') {
    const rates = (__ENV.STRESS_RPS || '10,25,50,100,10').split(',').map(Number);
    const stepSeconds = Number(__ENV.STRESS_STEP_SECONDS ?? 60);
    const maxVUs = Number(__ENV.STRESS_MAX_VUS ?? 200);
    if (![stepSeconds, maxVUs, ...rates].every((value) => Number.isSafeInteger(value) && value > 0)
      || rates.length < 3 || rates[0] !== rates.at(-1) || rates.slice(1, -1).some((rate, index) => rate <= rates[index])) {
      throw new Error('STRESS_RPS must increase by step and return to the first rate. Use positive integers for stress settings.');
    }
    return Object.fromEntries(rates.map((rate, index) => {
      const name = index === rates.length - 1 ? `recovery_${rate}rps` : `step_${rate}rps`;
      return [name, {
        executor: 'constant-arrival-rate', exec: 'stressAvailability', rate, timeUnit: '1s',
        duration: `${stepSeconds}s`, startTime: `${index * (stepSeconds + 5)}s`,
        preAllocatedVUs: Math.min(rate, maxVUs), maxVUs, gracefulStop: '5s',
      }];
    }));
  }
  const run = { executor: 'constant-vus', vus: profile === 'nfr' ? 10 : vus };
  const duration = __ENV.LOAD_DURATION || durations[profile];
  if (profile === 'nfr') {
    return {
      warmup: { ...run, duration: warmupDuration, gracefulStop: '0s' },
      nfr: { ...run, duration, startTime: warmupDuration, gracefulStop: '35s' },
    };
  }
  return { [profile]: { ...run, duration, gracefulStop: '35s' } };
}

const scenarios = workload();
const thresholds = {};
for (const name of Object.keys(scenarios).filter((scenario) => scenario !== 'warmup')) {
  thresholds[`checks{scenario:${name}}`] = [profile === 'smoke' ? 'rate==1' : 'rate>0.99'];
  thresholds[`http_req_failed{scenario:${name}}`] = [profile === 'smoke' ? 'rate==0' : 'rate<0.01'];
  const paths = profile === 'stress' ? [endpoints.availability] : measuredEndpoints;
  for (const path of paths) thresholds[`http_req_duration{scenario:${name},name:${path}}`] = [`p(95)<=${p95Ms}`];
  if (profile === 'stress') {
    thresholds[`dropped_iterations{scenario:${name}}`] = ['count==0'];
    thresholds[`http_reqs{scenario:${name}}`] = ['count>0'];
  }
}

export const options = {
  scenarios, thresholds, maxRedirects: 0,
  systemTags: ['scenario', 'name', 'method', 'status', 'expected_response', 'check', 'error_code'],
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const ok = http.expectedStatuses(200);

function getJson(path, name = path, headers = {}) {
  const response = http.get(`${baseUrl}${path}`, {
    headers, tags: { name }, timeout: '5s', responseCallback: ok,
  });
  let body;
  if (response.status === 200) {
    try {
      body = response.json();
    } catch {
      return { status: response.status, body: null };
    }
  }
  return { status: response.status, body };
}

export function setup() {
  const health = getJson('/health');
  if (health.body?.status !== 'ok') fail(`Backend health check failed (HTTP ${health.status})`);

  const branches = getJson(`${endpoints.branches}?pageSize=100`, endpoints.branches);
  if (!Array.isArray(branches.body?.items)) fail(`Cannot read branches (HTTP ${branches.status})`);
  const branch = branches.body.items.find(({ id, status }) => (
    status === 'ACTIVE' && (!__ENV.K6_BRANCH_ID || id === __ENV.K6_BRANCH_ID)
  ));
  if (!branch) fail('No matching active branch. Seed the test database or check K6_BRANCH_ID.');
  if (profile === 'nfr') {
    const fleet = getJson(`${api}/vehicles?pageSize=100`, endpoints.vehicle, { Authorization: `Bearer ${token}` });
    const actual = new Set(fleet.body?.items?.map(({ id }) => id));
    if (fleet.body?.meta?.total !== 100 || fixture.vehicles.some(({ id }) => !actual.has(id))) {
      fail('The target fleet must match all 100 vehicles in results/fixture.json');
    }
  }
  const targets = fixture?.vehicles.filter(({ branchId }) => !__ENV.K6_BRANCH_ID || branchId === __ENV.K6_BRANCH_ID);
  if (fixture && !targets.length) fail('The requested branch has no fixture vehicle');
  return targets || [{ branchId: branch.id, id: vehicleId }];
}

function currentTarget(targets) {
  return targets[exec.scenario.iterationInTest % targets.length];
}

function availability({ branchId, modelId }) {
  const daysUntilPickup = (exec.scenario.iterationInTest % 4) + 1;
  const from = new Date(Date.now() + daysUntilPickup * dayMs).toISOString();
  const to = new Date(Date.parse(from) + dayMs).toISOString();
  const query = `branchId=${encodeURIComponent(branchId)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const modelFilter = modelId ? `&vehicleModelId=${encodeURIComponent(modelId)}` : '';
  check(getJson(`${endpoints.availability}?${query}${modelFilter}`, endpoints.availability), {
    'availability matches the requested branch and period': ({ body }) => (
      body?.branchId === branchId && body.from === from && body.to === to
      && Array.isArray(body.items) && Array.isArray(body.suggestions) && Array.isArray(body.alternativeBranchIds)
    ),
  });
}

export function stressAvailability(targets) {
  availability(currentTarget(targets));
}

export default function (targets) {
  const target = currentTarget(targets);
  const { id, branchId } = target;
  check(getJson(endpoints.branches), {
    'branches returns a list': ({ body }) => Array.isArray(body?.items),
  });
  check(getJson(`${endpoints.models}?branchId=${encodeURIComponent(branchId)}`, endpoints.models), {
    'vehicle models returns a list': ({ body }) => Array.isArray(body?.items),
  });
  availability(target);

  if (token) {
    const path = `${api}/vehicles/${encodeURIComponent(id)}`;
    const headers = { Authorization: `Bearer ${token}` };
    check(getJson(path, endpoints.vehicle, headers), {
      'vehicle detail matches the requested vehicle': ({ body }) => body?.id === id && typeof body.status === 'string',
    });
    check(getJson(`${path}/timeline`, endpoints.timeline, headers), {
      'vehicle timeline matches the requested vehicle': ({ body }) => (
        body?.vehicleId === id && Array.isArray(body.items)
      ),
    });
  }

  if (profile !== 'smoke') sleep(1);
}
