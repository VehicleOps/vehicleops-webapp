import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApiClient } from '@vehicleops/api-client';
import { createDraftStore } from './drafts';
import { createOfflineQueue } from './queue';
import type { OfflineQueue } from './queue';

interface Call { method: string; path: string; body: unknown; key: string | null }
type Handler = (c: Call) => Response | 'network';

function setup(handler: Handler) {
  const calls: Call[] = [];
  const api = createApiClient({
    baseUrl: '/api/v1',
    getAccessToken: () => 't',
    refresh: async () => null,
    onUnauthenticated: () => {},
    fetchImpl: async (input, init) => {
      const headers = new Headers(init?.headers);
      const call: Call = {
        method: init?.method ?? 'GET', path: new URL(String(input), 'http://x').pathname.replace('/api/v1', ''),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined, key: headers.get('Idempotency-Key'),
      };
      calls.push(call);
      const out = handler(call);
      if (out === 'network') throw new TypeError('Failed to fetch');
      return out;
    },
  });
  return { api, calls };
}

const ok = (body: unknown = {}, status = 200) => Response.json(body, { status });
const problem = (status: number, code: string) => Response.json({ status, code }, { status });

let queue: OfflineQueue | null = null;
let n = 0;
const make = (handler: Handler, extra: { putStatus?: number } = {}) => {
  const { api, calls } = setup(handler);
  queue = createOfflineQueue({ api, dbName: `t-${++n}`, putFile: async () => new Response(null, { status: extra.putStatus ?? 200 }) });
  return { queue, calls };
};
afterEach(async () => {
  await queue?.close();
  queue = null;
});
beforeEach(() => void 0);

describe('hàng đợi ngoại tuyến', () => {
  it('gửi lệnh theo thứ tự, giữ Idempotency-Key, xóa khỏi hàng khi thành công', async () => {
    const { queue, calls } = make(() => ok());
    await queue.enqueue({ recordKey: 'BB-1', path: '/inspections/BB-1/sections/odo', method: 'PUT', body: { odo: 100 } });
    await queue.enqueue({ recordKey: 'BB-1', path: '/inspections/BB-1/submit' });
    expect(await queue.pendingCount()).toBe(2);
    const res = await queue.flush();
    expect(res).toEqual({ sent: 2, failed: 0, offline: false });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['PUT /inspections/BB-1/sections/odo', 'POST /inspections/BB-1/submit']);
    expect(calls.every((c) => c.key)).toBe(true);
    expect(await queue.pendingCount()).toBe(0);
  });

  it('mất mạng thì dừng, giữ nguyên thứ tự và dùng lại cùng Idempotency-Key ở lần sau', async () => {
    let offline = true;
    const { queue, calls } = make(() => (offline ? 'network' : ok()));
    await queue.enqueue({ recordKey: 'A', path: '/a' });
    await queue.enqueue({ recordKey: 'B', path: '/b' });
    expect(await queue.flush()).toEqual({ sent: 0, failed: 0, offline: true });
    expect(calls).toHaveLength(1);
    offline = false;
    expect((await queue.flush()).sent).toBe(2);
    expect(calls[1]?.key).toBe(calls[0]?.key);
    expect(calls[1]?.path).toBe('/a');
  });

  it('ảnh tải lên trước, mã tệp thay vào thân lệnh', async () => {
    const { queue, calls } = make((c) => (c.path === '/uploads' ? ok({ uploadUrl: 'http://store/x', method: 'PUT', fileId: 'F-1' }, 201) : ok()));
    const ref = await queue.enqueueUpload(new Blob(['jpg'], { type: 'image/jpeg' }), 'a.jpg', 'INSPECTION_PHOTO');
    await queue.enqueue({ recordKey: 'BB-1', path: '/inspections/BB-1/sections/exterior', method: 'PUT', body: { photoIds: [ref], note: 'ok' } });
    await queue.flush();
    expect(calls.map((c) => c.path)).toEqual(['/uploads', '/inspections/BB-1/sections/exterior']);
    expect(calls[1]?.body).toEqual({ photoIds: ['F-1'], note: 'ok' });
    expect(await queue.pendingCount()).toBe(0);
  });

  it('xung đột 412: đánh dấu lỗi, không ghi đè, chặn lệnh sau của cùng bản ghi nhưng không chặn bản ghi khác', async () => {
    const { queue, calls } = make((c) => (c.path === '/first' ? problem(412, 'VERSION_CONFLICT') : ok()));
    await queue.enqueue({ recordKey: 'BB-1', path: '/first' });
    await queue.enqueue({ recordKey: 'BB-1', path: '/second' });
    await queue.enqueue({ recordKey: 'BB-2', path: '/other' });
    const res = await queue.flush();
    expect(res).toEqual({ sent: 1, failed: 1, offline: false });
    expect(calls.map((c) => c.path)).toEqual(['/first', '/other']);
    const left = await queue.commands();
    expect(left.map((c) => [c.path, c.status])).toEqual([['/first', 'failed'], ['/second', 'pending']]);
    expect(left[0]?.failure).toMatchObject({ kind: 'conflict', httpStatus: 412, code: 'VERSION_CONFLICT' });
  });

  it('thử lại lệnh lỗi sau khi xem lại, hoặc bỏ lệnh', async () => {
    let reject = true;
    const { queue } = make(() => (reject ? problem(422, 'GUARD_FAILED') : ok()));
    const cmd = await queue.enqueue({ recordKey: 'X', path: '/x' });
    expect((await queue.flush()).failed).toBe(1);
    reject = false;
    await queue.retry(cmd.id);
    expect((await queue.flush()).sent).toBe(1);
    const gone = await queue.enqueue({ recordKey: 'Y', path: '/y' });
    await queue.discard(gone.id);
    expect(await queue.pendingCount()).toBe(0);
  });

  it('bỏ được ảnh chưa tải lên khỏi hàng đợi', async () => {
    const { queue } = make(() => ok());
    const ref = await queue.enqueueUpload(new Blob(['x'], { type: 'image/jpeg' }), 'a.jpg', 'INCIDENT_PHOTO');
    expect(await queue.pendingCount()).toBe(1);
    expect(await queue.discardUpload(ref.$upload)).toBe(true);
    expect(await queue.pendingCount()).toBe(0);
    expect(await queue.discardUpload('khong-co')).toBe(false);
  });

  it('gọi flush chồng nhau chỉ gửi một lần', async () => {
    const { queue, calls } = make(() => ok());
    await queue.enqueue({ recordKey: 'A', path: '/a' });
    await Promise.all([queue.flush(), queue.flush()]);
    expect(calls).toHaveLength(1);
  });

  it('thông báo cho người nghe khi hàng đợi đổi', async () => {
    const { queue } = make(() => ok());
    let hits = 0;
    const off = queue.subscribe(() => hits++);
    await queue.enqueue({ recordKey: 'A', path: '/a' });
    await queue.flush();
    off();
    expect(hits).toBeGreaterThanOrEqual(2);
  });
});

describe('bản nháp', () => {
  it('lưu, đọc lại, liệt kê và xóa', async () => {
    const store = createDraftStore(`d-${++n}`);
    await store.save('inspection:BB-1', { odo: 12, groups: ['odo'] });
    expect((await store.load<{ odo: number }>('inspection:BB-1'))?.value.odo).toBe(12);
    expect(await store.keys()).toEqual(['inspection:BB-1']);
    await store.remove('inspection:BB-1');
    expect(await store.load('inspection:BB-1')).toBeUndefined();
  });
});
