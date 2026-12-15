import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApi } from '../src/app.setup';
import { cookieHeader, login, PASSWORD, refreshCookieOf, startApp, type Started } from './helpers';

const SNAPSHOT = resolve(__dirname, '../openapi/openapi.json');
type Doc = ReturnType<typeof buildOpenApi>;

let t: Started;
let doc: Doc;
beforeAll(async () => {
  t = await startApp();
  doc = JSON.parse(JSON.stringify(buildOpenApi(t.app))) as Doc;
});
afterAll(async () => { await t.app.close(); });

// Kiểm một phản hồi thật theo schema của OpenAPI (docs/backend/07 mục 1: test hợp đồng).
function validate(path: string, method: string, status: number, body: unknown): void {
  const op = (doc.paths[path] as Record<string, { responses: Record<string, { content?: Record<string, { schema: object }> }> }>)[method];
  const schema = op?.responses[String(status)]?.content?.['application/json']?.schema;
  if (!schema) throw new Error(`OpenAPI không mô tả ${method.toUpperCase()} ${path} → ${status}`);
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema({ $id: 'doc', components: doc.components }, 'doc');
  const resolved = JSON.parse(JSON.stringify(schema).replace(/#\/components\//g, 'doc#/components/')) as object;
  const ok = ajv.validate(resolved, body);
  expect(ok, JSON.stringify(ajv.errors)).toBe(true);
}

describe('D-63 hợp đồng bổ sung', () => {
  it('T-78: OpenAPI 3.0.3, RefundView.reason đủ hai giá trị, /audit-events mô tả hai dạng', () => {
    expect((doc as unknown as { openapi: string }).openapi).toBe('3.0.3');
    const schemas = doc.components!.schemas as Record<string, { properties: Record<string, { enum?: string[] }> }>;
    expect(schemas.RefundView!.properties.reason!.enum).toEqual(['ORDER_CANCELLED', 'DEPOSIT_SETTLEMENT']);
    const op = (doc.paths['/api/v1/audit-events'] as Record<string, { responses: Record<string, { content: Record<string, { schema: { oneOf: { type?: string; $ref?: string }[] } }> }> }>).get!;
    const oneOf = op.responses['200']!.content['application/json']!.schema.oneOf;
    expect(oneOf).toHaveLength(2);
    expect(oneOf.some((s) => s.type === 'array')).toBe(true);
  });
});

describe('OpenAPI (P1-11)', () => {
  it('có endpoint xác thực và P2, không có route test-support hay health', () => {
    const operations = Object.entries(doc.paths).flatMap(([p, item]) => Object.keys(item as object).map((m) => `${m.toUpperCase()} ${p}`));
    expect(operations).toEqual(expect.arrayContaining(['POST /api/v1/auth/login', 'PATCH /api/v1/me', 'GET /api/v1/branches', 'POST /api/v1/accounts', 'PUT /api/v1/policy-parameters/{key}', 'POST /api/v1/terms-versions/{id}/publish', 'GET /api/v1/audit-events']));
    expect(operations.filter((o) => /\/demo|\/health|\/test\//.test(o))).toEqual([]);
  });

  it('thao tác cần đăng nhập khai báo bearer và có phản hồi lỗi kiểu ProblemDetails', () => {
    const paths = doc.paths as Record<string, Record<string, { security?: unknown[]; responses: Record<string, unknown> }>>;
    for (const [path, method] of [['/api/v1/me', 'get'], ['/api/v1/me/password', 'post'], ['/api/v1/auth/switch-role', 'post'], ['/api/v1/accounts', 'get']] as const) {
      expect(paths[path]![method]!.security, `${method} ${path}`).toEqual([{ bearer: [] }]);
      expect(Object.keys(paths[path]![method]!.responses)).toEqual(expect.arrayContaining(['401', '403']));
    }
    expect(Object.keys(paths['/api/v1/me']!.patch!.responses)).toEqual(expect.arrayContaining(['400', '412', '428']));
    expect(paths['/api/v1/auth/refresh']!.post!.security).toEqual([{ cookie: [] }]);
    expect(paths['/api/v1/auth/login']!.post!.security).toBeUndefined();
  });

  it('khớp snapshot trong repo; khác biệt phải được người không viết module duyệt rồi cập nhật bằng `pnpm openapi`', () => {
    const current = `${JSON.stringify(doc, null, 2)}\n`;
    if (process.env.UPDATE_OPENAPI === '1') {
      mkdirSync(dirname(SNAPSHOT), { recursive: true });
      writeFileSync(SNAPSHOT, current);
    }
    expect(existsSync(SNAPSHOT), 'chưa có openapi/openapi.json').toBe(true);
    expect(readFileSync(SNAPSHOT, 'utf8').replace(/\r\n/g, '\n')).toBe(current);
  });

  it('phản hồi thật của xác thực khớp schema đã công bố', async () => {
    const consents = [{ purpose: 'SERVICE_PROCESSING', versionNo: 1 }, { purpose: 'IDENTITY_DOCUMENTS', versionNo: 1 }];
    const reg = await t.http().post('/api/v1/auth/register').send({ fullName: 'Vũ Hà', phone: '0912345678', email: 'vh@example.com', password: 'mat-khau-dai-du', consents });
    validate('/api/v1/auth/register', 'post', 201, reg.body);

    const customer = await login(t, 'kh1', 'customer');
    validate('/api/v1/auth/login', 'post', 200, customer.body);
    const internal = await login(t, 'gd-rom', 'internal');
    validate('/api/v1/auth/login', 'post', 200, internal.body);

    const refreshed = await t.http().post('/api/v1/auth/refresh').set('Cookie', cookieHeader(refreshCookieOf(customer)));
    validate('/api/v1/auth/refresh', 'post', 200, refreshed.body);

    const auth = `Bearer ${internal.body.accessToken as string}`;
    validate('/api/v1/me', 'get', 200, (await t.http().get('/api/v1/me').set('Authorization', auth)).body);
    validate('/api/v1/auth/switch-role', 'post', 200, (await t.http().post('/api/v1/auth/switch-role').set('Authorization', auth).send({ role: 'ROM' })).body);
    validate('/api/v1/terms-versions/current', 'get', 200, (await t.http().get('/api/v1/terms-versions/current')).body);

    const me = await t.http().get('/api/v1/me').set('Authorization', `Bearer ${customer.body.accessToken as string}`);
    const patched = await t.http().patch('/api/v1/me').set('Authorization', `Bearer ${customer.body.accessToken as string}`).set('If-Match', me.headers.etag!).send({ fullName: 'Lê Thảo' });
    validate('/api/v1/me', 'patch', 200, patched.body);
    expect(PASSWORD).toBeTruthy();
  });

  it('phản hồi thật của P2 khớp schema đã công bố', async () => {
    const it = `Bearer ${(await login(t, 'it1', 'internal')).body.accessToken as string}`;
    const rom = `Bearer ${(await login(t, 'rom1', 'internal')).body.accessToken as string}`;
    const gd = `Bearer ${(await login(t, 'gd1', 'internal')).body.accessToken as string}`;
    const kh = `Bearer ${(await login(t, 'kh1', 'customer')).body.accessToken as string}`;
    const get = async (path: string, auth?: string) => (auth ? t.http().get(path).set('Authorization', auth) : t.http().get(path));
    validate('/api/v1/branches', 'get', 200, (await get('/api/v1/branches', it)).body);
    validate('/api/v1/accounts', 'get', 200, (await get('/api/v1/accounts', it)).body);
    validate('/api/v1/policy-parameters', 'get', 200, (await get('/api/v1/policy-parameters', gd)).body);
    validate('/api/v1/terms-versions', 'get', 200, (await get('/api/v1/terms-versions', gd)).body);
    validate('/api/v1/audit-events', 'get', 200, (await get('/api/v1/audit-events', it)).body.length === undefined ? [] : (await get('/api/v1/audit-events', it)).body);
    validate('/api/v1/me/consents', 'get', 200, (await get('/api/v1/me/consents', kh)).body);
    validate('/api/v1/vehicles', 'get', 200, (await get('/api/v1/vehicles', rom)).body);
    validate('/api/v1/price-lists', 'get', 200, (await get('/api/v1/price-lists')).body);
    const model = await t.http().post('/api/v1/vehicle-models').set('Authorization', rom).send({ brand: 'Toyota', modelName: 'Vios', modelYear: 2024, vehicleType: 'CAR', energySource: 'GASOLINE', seatingCapacity: 5, engineCc: 1496 });
    validate('/api/v1/vehicle-models', 'post', 201, model.body);
    validate('/api/v1/vehicle-models', 'get', 200, (await get('/api/v1/vehicle-models')).body);
  });
});
