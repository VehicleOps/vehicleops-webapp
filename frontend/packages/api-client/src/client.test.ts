import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError, createApiClient, shouldRetryQuery } from './index';

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function setup(responses: Array<Response | Error>, token: string | null = 'tok') {
  const fetchImpl = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error('hết phản hồi giả lập');
    if (next instanceof Error) throw next;
    return next;
  });
  const refresh = vi.fn<() => Promise<string | null>>(async () => 'tok2');
  const onUnauthenticated = vi.fn();
  const client = createApiClient({
    baseUrl: '/api/v1',
    getAccessToken: () => token,
    refresh,
    onUnauthenticated,
    fetchImpl,
  });
  return { client, fetchImpl, refresh, onUnauthenticated };
}

describe('createApiClient', () => {
  it('bỏ qua bộ nhớ đệm HTTP khi đọc số dư nhưng vẫn trả ETag cho lệnh ghi', async () => {
    const { client, fetchImpl } = setup([json(200, { pendingCashRefund: 0 }, { ETag: '"v5"' })]);
    const res = await client.get('/rental-orders/DT-1', { cache: 'no-store' });
    expect(fetchImpl.mock.calls[0]![1]?.cache).toBe('no-store');
    expect(res.etag).toBe('"v5"');
  });

  it('gửi Bearer, If-Match, Idempotency-Key và query', async () => {
    const { client, fetchImpl } = setup([json(200, { ok: true }, { ETag: '"v2"' })]);
    const res = await client.post<{ ok: boolean }>('/rental-orders/DT-1/cancel', {
      query: { page: 2, skip: undefined },
      body: { reason: 'x' },
      ifMatch: '"v1"',
      idempotencyKey: 'key-1',
    });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('/api/v1/rental-orders/DT-1/cancel?page=2');
    const headers = init!.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer tok');
    expect(headers['If-Match']).toBe('"v1"');
    expect(headers['Idempotency-Key']).toBe('key-1');
    expect(res.etag).toBe('"v2"');
  });

  it('trả location và Retry-After của phản hồi 202', async () => {
    const { client } = setup([
      json(202, { requestId: 'REQ-1' }, { Location: '/reservation-requests/REQ-1', 'Retry-After': '1' }),
    ]);
    const res = await client.post('/rental-orders');
    expect(res.status).toBe(202);
    expect(res.location).toBe('/reservation-requests/REQ-1');
    expect(res.retryAfterSeconds).toBe(1);
  });

  it('refresh một lần rồi gửi lại khi nhận 401', async () => {
    const { client, refresh, fetchImpl } = setup([
      json(401, { code: 'UNAUTHENTICATED' }),
      json(200, { id: 1 }),
    ]);
    const res = await client.get<{ id: number }>('/me');
    expect(res.data.id).toBe(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    const retryHeaders = fetchImpl.mock.calls[1]![1]!.headers as Record<string, string>;
    expect(retryHeaders.Authorization).toBe('Bearer tok2');
  });

  it('các yêu cầu đồng thời chờ chung một lần refresh', async () => {
    const { client, refresh } = setup([
      json(401, {}),
      json(401, {}),
      json(200, { n: 1 }),
      json(200, { n: 2 }),
    ]);
    await Promise.all([client.get('/a'), client.get('/b')]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('chuyển về đăng nhập khi refresh thất bại', async () => {
    const { client, refresh, onUnauthenticated } = setup([json(401, { code: 'UNAUTHENTICATED' })]);
    refresh.mockResolvedValueOnce(null);
    await expect(client.get('/me')).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('không refresh với endpoint ẩn danh', async () => {
    const { client, refresh } = setup([json(401, { code: 'UNAUTHENTICATED' })]);
    await expect(client.post('/auth/login', { anonymous: true })).rejects.toMatchObject({ status: 401 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('đọc Problem Details, lỗi theo trường và Retry-After', async () => {
    const { client } = setup([
      json(
        400,
        { code: 'VALIDATION_ERROR', detail: 'sai', errors: [{ field: 'email', message: 'Email không hợp lệ' }] },
        { 'Retry-After': '30' },
      ),
    ]);
    const error = await client.post('/auth/register').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.code).toBe('VALIDATION_ERROR');
    expect(apiError.fieldErrors[0]?.field).toBe('email');
    expect(apiError.retryAfterSeconds).toBe(30);
    expect(apiError.presentation.kind).toBe('validation');
  });

  it('412 mang etag hiện hành trong body và được phân loại version-conflict', async () => {
    const { client } = setup([json(412, { code: 'VERSION_CONFLICT', currentETag: '"v3"' })]);
    const error = (await client.put('/policy-parameters/H').catch((e: unknown) => e)) as ApiError;
    expect(error.presentation.kind).toBe('version-conflict');
    expect(error.body?.currentETag).toBe('"v3"');
  });

  it('lỗi mạng thành NetworkError', async () => {
    const { client } = setup([new TypeError('Failed to fetch')]);
    await expect(client.get('/me')).rejects.toBeInstanceOf(NetworkError);
  });

  it('thân không phải JSON vẫn thành ApiError', async () => {
    const { client } = setup([new Response('Bad gateway', { status: 502 })]);
    const error = (await client.get('/me').catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(502);
    expect(error.presentation.kind).toBe('connection');
  });
});

describe('shouldRetryQuery', () => {
  it('không thử lại lỗi 4xx đã rõ nguyên nhân', () => {
    for (const status of [400, 401, 403, 404, 409, 412, 422]) expect(shouldRetryQuery(0, new ApiError(status, undefined))).toBe(false);
  });
  it('thử lại 408, 429, 5xx và lỗi mạng, tối đa 3 lần', () => {
    for (const status of [408, 429, 500, 503]) expect(shouldRetryQuery(0, new ApiError(status, undefined))).toBe(true);
    expect(shouldRetryQuery(2, new NetworkError())).toBe(true);
    expect(shouldRetryQuery(3, new NetworkError())).toBe(false);
  });
});
