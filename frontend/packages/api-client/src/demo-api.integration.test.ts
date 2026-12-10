import { describe, expect, it } from 'vitest';
import { ApiError, createApiClient } from './index';

// Chỉ chạy khi demo-api đang chạy: DEMO_API_URL=http://localhost:3000/api/v1 pnpm test
const baseUrl = process.env.DEMO_API_URL;

function clientFor(token: string | null) {
  return createApiClient({
    baseUrl: baseUrl as string,
    getAccessToken: () => token,
    refresh: async () => null,
    onUnauthenticated: () => undefined,
  });
}

describe.skipIf(!baseUrl)('api-client với demo-api', () => {
  it('đọc danh sách thông báo kèm số chưa đọc', async () => {
    const res = await clientFor('kh1').get<{ meta: { unreadCount: number } }>('/notifications');
    expect(res.status).toBe(200);
    expect(typeof res.data.meta.unreadCount).toBe('number');
  });

  it('token sai trả 401 dạng Problem Details', async () => {
    const error = await clientFor('khong-ton-tai').get('/notifications').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('UNAUTHENTICATED');
  });

  it('lệnh ghi thiếu If-Match trả 428, sai If-Match trả 412 kèm ETag hiện hành', async () => {
    const gd = clientFor('gd1');
    const missing = (await gd.put('/policy-parameters/H', { body: { value: 20 } }).catch((e: unknown) => e)) as ApiError;
    expect(missing.status).toBe(428);
    const stale = (await gd
      .put('/policy-parameters/H', { body: { value: 20 }, ifMatch: '"v999"' })
      .catch((e: unknown) => e)) as ApiError;
    expect(stale.status).toBe(412);
    expect(stale.presentation.kind).toBe('version-conflict');
  });

  it('ROM ghi tham số chính sách nhận 403', async () => {
    const policy = await clientFor('rom1').get<unknown>('/policy-parameters');
    expect(policy.status).toBe(200);
    const error = (await clientFor('rom1')
      .put('/policy-parameters/H', { body: { value: 20 }, ifMatch: '"v1"' })
      .catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(403);
  });
});
