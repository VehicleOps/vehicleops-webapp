import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSseParser, startEventStream, type ServerEvent } from './events';

afterEach(() => vi.useRealTimers());

function streamOf(...chunks: string[]): Response {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } }), { status: 200 });
}

describe('createSseParser', () => {
  it('ghép sự kiện bị cắt giữa các đoạn, bỏ dòng chú thích và nhịp duy trì', () => {
    const got: ServerEvent[] = [];
    const p = createSseParser((e) => got.push(e));
    p.feed('retry: 3000\n\n: heartbeat\n\nid: 7\nevent: entity.upd');
    p.feed('ated\ndata: {"entityId":"DT-1"}\n\n');
    expect(got).toEqual([{ id: '7', type: 'entity.updated', data: '{"entityId":"DT-1"}' }]);
  });

  it('nhiều dòng data nối bằng xuống dòng; không có data thì không phát sự kiện', () => {
    const got: ServerEvent[] = [];
    const p = createSseParser((e) => got.push(e));
    p.feed('event: x\ndata: a\ndata: b\n\nevent: y\n\n');
    expect(got).toHaveLength(1);
    expect(got[0]?.data).toBe('a\nb');
  });
});

describe('startEventStream', () => {
  it('gửi Bearer, nhận sự kiện và nối lại với Last-Event-ID', async () => {
    const seen: Record<string, string>[] = [];
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      seen.push(Object.fromEntries(new Headers(init?.headers).entries()));
      return seen.length === 1 ? streamOf('id: 3\nevent: notification.created\ndata: {}\n\n') : streamOf(': ok\n\n');
    });
    const events: ServerEvent[] = [];
    const stop = startEventStream({ url: '/api/v1/events/stream', getToken: () => 'tok', refresh: async () => null, onEvent: (e) => events.push(e), fetchImpl: fetchImpl as unknown as typeof fetch, retryBaseMs: 1 });
    await vi.waitFor(() => expect(fetchImpl.mock.calls.length).toBeGreaterThanOrEqual(2));
    stop();
    expect(events[0]?.type).toBe('notification.created');
    expect(seen[0]?.authorization).toBe('Bearer tok');
    expect(seen[1]?.['last-event-id']).toBe('3');
  });

  it('nhận 401 thì làm mới token một lần rồi nối lại', async () => {
    let n = 0;
    const fetchImpl = vi.fn(async (_u: unknown, init?: RequestInit) => {
      n += 1;
      const auth = new Headers(init?.headers).get('Authorization');
      return auth === 'Bearer moi' ? streamOf('id: 1\nevent: a\ndata: x\n\n') : new Response(null, { status: 401 });
    });
    let token = 'cu';
    const refresh = vi.fn(async () => { token = 'moi'; return token; });
    const events: ServerEvent[] = [];
    const stop = startEventStream({ url: '/s', getToken: () => token, refresh, onEvent: (e) => events.push(e), fetchImpl: fetchImpl as unknown as typeof fetch, retryBaseMs: 1 });
    await vi.waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
    stop();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(n).toBeGreaterThanOrEqual(2);
  });

  it('mất luồng quá số lần cho phép thì chuyển sang hỏi lại định kỳ rồi thôi khi luồng nối lại được', async () => {
    const states: string[] = [];
    const events: ServerEvent[] = [];
    let healthy = false;
    const fetchImpl = vi.fn(async () => (healthy ? streamOf(': ok\n\n') : new Response(null, { status: 503 })));
    const stop = startEventStream({ url: '/s', getToken: () => 't', refresh: async () => null, onEvent: (e) => events.push(e), onState: (s) => states.push(s), fetchImpl: fetchImpl as unknown as typeof fetch, maxFailures: 3, pollMs: 20, retryBaseMs: 1 });
    await vi.waitFor(() => expect(states).toContain('polling'));
    await vi.waitFor(() => expect(events.some((e) => e.type === 'poll')).toBe(true));
    healthy = true;
    await vi.waitFor(() => expect(states.slice(states.indexOf('polling'))).toContain('connected'), { timeout: 5000 });
    stop();
    const polls = events.filter((e) => e.type === 'poll').length;
    await new Promise((r) => setTimeout(r, 80));
    expect(events.filter((e) => e.type === 'poll').length).toBe(polls);
  });

  it('làm mới ngay khi chuyển sang hỏi định kỳ, không chờ hết chu kỳ đầu tiên', async () => {
    const events: ServerEvent[] = [];
    const fetchImpl = vi.fn(async () => new Response(null, { status: 503 }));
    const stop = startEventStream({ url: '/s', getToken: () => 't', refresh: async () => null, onEvent: (e) => events.push(e), fetchImpl: fetchImpl as unknown as typeof fetch, maxFailures: 3, pollMs: 60_000, retryBaseMs: 1 });
    await vi.waitFor(() => expect(events.some((e) => e.type === 'poll')).toBe(true), { timeout: 2000 });
    stop();
  });
});
