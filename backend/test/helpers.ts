import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { Client } from 'pg';
import request from 'supertest';
import { buildOpenApi } from '../src/app.setup';
import { createTestApp, type TestApp } from '../src/test-support/create-app';

export const PASSWORD = 'Demo@12345';

export type Started = TestApp & { http: () => ReturnType<typeof request> };

export async function startApp(extra: Parameters<typeof createTestApp>[0] = []): Promise<Started> {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    ENABLE_TEST_SUPPORT: '1',
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    DATABASE_URL_MIGRATE: process.env.TEST_DATABASE_URL_MIGRATE,
    JWT_SIGNING_KEY: 'test-signing-key-test-signing-key-123456',
    IDENTITY_DOC_KEY: Buffer.alloc(32, 7).toString('base64'),
    TERMS_SUBSTITUTION_VERSIONS: '8cb39b98-910a-4aeb-9de1-1cabcd93d266:1',
    JWT_ISSUER: 'vehicleops',
    COOKIE_SECURE: 'false',
    S3_ENDPOINT: 'http://storage.test',
    S3_ACCESS_KEY: 'test',
    S3_SECRET_KEY: 'test-secret',
    CORS_ORIGINS: 'http://localhost:5171,http://localhost:5172',
    CUSTOMER_APP_URL: 'http://localhost:5171',
    INTERNAL_APP_URL: 'http://localhost:5172',
  });
  const t = await createTestApp(extra);
  checkDeclaredStatuses(t);
  const started: Started = { ...t, http: () => request(t.app.getHttpServer()) };
  await resetData(started);
  return started;
}

// Mọi mã lỗi 4xx mà test nhận được phải có trong OpenAPI của thao tác đó (docs/backend/07 mục 1); báo khi đóng ứng dụng.
function checkDeclaredStatuses({ app }: TestApp): void {
  const paths = buildOpenApi(app).paths as unknown as Record<string, Record<string, { responses: Record<string, unknown> }>>;
  const missing = new Set<string>();
  (app.getHttpServer() as Server).prependListener('request', (req: IncomingMessage & { route?: { path: string } }, res: ServerResponse) => {
    res.on('finish', () => {
      const path = req.route?.path.replace(/:(\w+)/g, '{$1}');
      const op = path === undefined ? undefined : paths[path]?.[req.method!.toLowerCase()];
      if (op && !path!.startsWith('/api/v1/test/') && res.statusCode >= 400 && res.statusCode < 500 && !op.responses[res.statusCode]) missing.add(`${req.method} ${path} → ${res.statusCode}`);
    });
  });
  const close = app.close.bind(app);
  app.close = async () => {
    await close();
    if (missing.size > 0) throw new Error(`OpenAPI chưa khai báo: ${[...missing].sort().join('; ')}`);
  };
}

export async function resetData(t: Pick<Started, 'http'>): Promise<void> {
  const res = await t.http().post('/demo/reset');
  if (res.status !== 201 && res.status !== 200) throw new Error(`reset thất bại: ${res.status} ${res.text}`);
}

async function query<T extends object>(url: string | undefined, sql: string, values: unknown[]): Promise<T[]> {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query(sql, values)).rows as T[];
  } finally {
    await c.end();
  }
}

export const ownerQuery = <T extends object = Record<string, unknown>>(sql: string, values: unknown[] = []) =>
  query<T>(process.env.TEST_DATABASE_URL_MIGRATE, sql, values);
export const appQuery = <T extends object = Record<string, unknown>>(sql: string, values: unknown[] = []) =>
  query<T>(process.env.TEST_DATABASE_URL, sql, values);

export const refreshCookieOf = (res: request.Response): string => {
  const raw = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('refresh_token='));
  if (!raw) throw new Error('Không có cookie refresh_token');
  return raw;
};
export const cookieHeader = (setCookie: string): string => setCookie.split(';')[0]!;

export const login = (t: Pick<Started, 'http'>, token: string, audience?: 'customer' | 'internal', password = PASSWORD) =>
  t.http().post('/api/v1/auth/login').send({ identifier: `${token}@vehicleops.local`, password, ...(audience && { audience }) });

export async function bearer(t: Pick<Started, 'http'>, token: string): Promise<string> {
  const res = await login(t, token);
  if (res.status !== 200 || !res.body.accessToken) throw new Error(`Đăng nhập ${token} thất bại: ${res.status}`);
  return `Bearer ${res.body.accessToken as string}`;
}
