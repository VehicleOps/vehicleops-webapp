import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './index';

// Hai client cùng nhận 401 giống hai tab cùng origin; `navigator.locks` giả lập là hàng đợi FIFO dùng chung.
function fakeLocks() {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    request: vi.fn(<T>(_name: string, cb: () => Promise<T>): Promise<T> => {
      const run = tail.then(cb, cb);
      tail = run.catch(() => undefined);
      return run;
    }),
  };
}

function client(refresh: () => Promise<string | null>) {
  let first = true;
  const fetchImpl = vi.fn<typeof fetch>(async () => {
    const was = first;
    first = false;
    return was ? new Response('{}', { status: 401 }) : new Response('{}', { status: 200 });
  });
  return createApiClient({ baseUrl: '/api/v1', getAccessToken: () => 'tok', refresh, onUnauthenticated: vi.fn(), fetchImpl });
}

afterEach(() => vi.unstubAllGlobals());

describe('khóa refresh giữa các tab (D-22)', () => {
  it('hai client refresh lần lượt, không chồng nhau', async () => {
    vi.stubGlobal('navigator', { locks: fakeLocks() });
    let running = 0;
    let maxRunning = 0;
    const refresh = vi.fn(async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 10));
      running -= 1;
      return 'moi';
    });
    await Promise.all([client(refresh).get('/me'), client(refresh).get('/me')]);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(maxRunning).toBe(1);
  });

  it('trong một tab, các yêu cầu đồng thời vẫn gom về một lần refresh', async () => {
    const locks = fakeLocks();
    vi.stubGlobal('navigator', { locks });
    const refresh = vi.fn(async () => 'moi');
    const c = createApiClient({
      baseUrl: '/api/v1', getAccessToken: () => 'tok', refresh, onUnauthenticated: vi.fn(),
      fetchImpl: vi.fn<typeof fetch>(async (_u, init) => ((init?.headers as Record<string, string>).Authorization === 'Bearer moi' ? new Response('{}') : new Response('{}', { status: 401 }))),
    });
    await Promise.all([c.get('/a'), c.get('/b'), c.get('/c')]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(locks.request).toHaveBeenCalledTimes(1);
  });

  it('không có navigator.locks thì gọi refresh trực tiếp', async () => {
    vi.stubGlobal('navigator', {});
    const refresh = vi.fn(async () => 'moi');
    await client(refresh).get('/me');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('luồng SSE nhận 401 cũng refresh qua khóa', async () => {
    const locks = fakeLocks();
    vi.stubGlobal('navigator', { locks });
    const refresh = vi.fn(async () => 'moi');
    let calls = 0;
    const fetchImpl = vi.fn<typeof fetch>(async () => (++calls === 1 ? new Response('{}', { status: 401 }) : new Promise<Response>(() => undefined)));
    const c = createApiClient({ baseUrl: '/api/v1', getAccessToken: () => 'tok', refresh, onUnauthenticated: vi.fn(), fetchImpl });
    const stop = c.subscribe('/events/stream', { onEvent: vi.fn(), retryBaseMs: 1 });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(locks.request).toHaveBeenCalledTimes(1);
    stop();
  });
});
