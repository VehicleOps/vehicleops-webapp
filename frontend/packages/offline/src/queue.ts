import { openDB } from 'idb';
import type { IDBPDatabase } from 'idb';
import { ApiError, NetworkError } from '@vehicleops/api-client';
import type { ApiClient } from '@vehicleops/api-client';

/**
 * Hàng đợi ngoại tuyến của Tác nghiệp (CLAUDE.md Mục 11.4).
 *
 * - Chỉ xếp hàng thao tác ghi nhận quan sát tại chỗ, nhận muộn không đổi nghĩa và gửi lại an toàn.
 * - Khi có mạng: tải ảnh trước, rồi gửi lệnh theo thứ tự; mỗi lệnh giữ nguyên `Idempotency-Key` cho mọi lần thử.
 * - Lệnh cùng `recordKey` (ví dụ một biên bản) chạy tuần tự; một lệnh lỗi chặn các lệnh sau của cùng bản ghi.
 * - Xung đột (412, 409) và lỗi dữ liệu (4xx): đánh dấu lỗi, không ghi đè, chờ NVVH xem lại.
 */

export type UploadPurpose = 'INCIDENT_PHOTO' | 'INSPECTION_PHOTO' | 'SIGNATURE' | 'IDENTITY_DOCUMENT';

/** Chỗ trong thân lệnh sẽ được thay bằng mã tệp sau khi ảnh tải xong. */
export interface UploadRef { $upload: string }

export type QueueStatus = 'pending' | 'failed';

export interface QueuedCommand {
  id: string;
  seq: number;
  recordKey: string;
  method: 'POST' | 'PUT' | 'PATCH';
  path: string;
  body?: unknown;
  idempotencyKey: string;
  status: QueueStatus;
  /** Mã lỗi dễ đọc cho giao diện: CONFLICT, REJECTED, hoặc mã `code` của API. */
  failure?: { kind: 'conflict' | 'rejected'; httpStatus: number; code?: string };
  attempts: number;
  createdAt: string;
}

export interface QueuedUpload {
  id: string;
  blob: Blob;
  name: string;
  purpose: UploadPurpose;
  /** Có sau khi tải thành công; giữ lại để các lệnh tham chiếu. */
  fileId?: string;
  attempts: number;
  createdAt: string;
}

export interface UploadTicket { uploadUrl: string; method: string; headers?: Record<string, string>; fileId: string }

export interface QueueOptions {
  api: ApiClient;
  /** Tên cơ sở dữ liệu; mỗi người dùng nên có kho riêng để không lẫn dữ liệu giữa các tài khoản. */
  dbName?: string;
  /** Mặc định `fetch`. Tách ra để thay trong kiểm thử. */
  putFile?: (ticket: UploadTicket, blob: Blob) => Promise<Response>;
}

export type FlushResult = { sent: number; failed: number; offline: boolean };

export function createOfflineQueue(options: QueueOptions) {
  const { api, dbName = 'vehicleops-ops' } = options;
  const putFile = options.putFile ?? ((t: UploadTicket, blob: Blob) => fetch(t.uploadUrl, { method: t.method, ...(t.headers && { headers: t.headers }), body: blob }));
  const listeners = new Set<() => void>();
  let dbPromise: Promise<IDBPDatabase> | null = null;
  let flushing: Promise<FlushResult> | null = null;

  const db = () =>
    (dbPromise ??= openDB(dbName, 1, {
      upgrade(d) {
        d.createObjectStore('commands', { keyPath: 'id' }).createIndex('seq', 'seq');
        d.createObjectStore('uploads', { keyPath: 'id' });
      },
    }));
  const emit = () => listeners.forEach((l) => l());

  async function nextSeq(): Promise<number> {
    const all = await (await db()).getAll('commands');
    return all.reduce((m: number, c: QueuedCommand) => Math.max(m, c.seq), 0) + 1;
  }

  async function enqueueUpload(blob: Blob, name: string, purpose: UploadPurpose): Promise<UploadRef> {
    const id = crypto.randomUUID();
    const item: QueuedUpload = { id, blob, name, purpose, attempts: 0, createdAt: new Date().toISOString() };
    await (await db()).put('uploads', item);
    emit();
    return { $upload: id };
  }

  async function enqueue(cmd: { recordKey: string; method?: QueuedCommand['method']; path: string; body?: unknown }): Promise<QueuedCommand> {
    const item: QueuedCommand = {
      id: crypto.randomUUID(), seq: await nextSeq(), recordKey: cmd.recordKey, method: cmd.method ?? 'POST', path: cmd.path,
      ...(cmd.body !== undefined && { body: cmd.body }), idempotencyKey: crypto.randomUUID(), status: 'pending', attempts: 0, createdAt: new Date().toISOString(),
    };
    await (await db()).put('commands', item);
    emit();
    return item;
  }

  async function commands(): Promise<QueuedCommand[]> {
    return ((await (await db()).getAll('commands')) as QueuedCommand[]).sort((a, b) => a.seq - b.seq);
  }

  /** Số mục còn chờ đồng bộ (lệnh chưa gửi, lệnh lỗi và ảnh chưa tải); dùng cho huy hiệu "Chờ đồng bộ n". */
  async function pendingCount(): Promise<number> {
    const d = await db();
    return (await d.count('commands')) + (await d.count('uploads'));
  }

  async function uploadOne(u: QueuedUpload): Promise<string> {
    if (u.fileId) return u.fileId;
    const d = await db();
    await d.put('uploads', { ...u, attempts: u.attempts + 1 });
    const ticket = (await api.post<UploadTicket>('/uploads', { body: { purpose: u.purpose, contentType: u.blob.type, sizeBytes: u.blob.size } })).data;
    const res = await putFile(ticket, u.blob);
    if (!res.ok) throw new NetworkError(new Error(`Tải tệp lên thất bại (${res.status})`));
    await d.put('uploads', { ...u, attempts: u.attempts + 1, fileId: ticket.fileId });
    return ticket.fileId;
  }

  async function resolveBody(body: unknown, fileIds: Map<string, string>): Promise<unknown> {
    if (Array.isArray(body)) return Promise.all(body.map((x) => resolveBody(x, fileIds)));
    if (body && typeof body === 'object') {
      const ref = (body as Partial<UploadRef>).$upload;
      if (typeof ref === 'string') {
        let id = fileIds.get(ref);
        if (!id) {
          const u = (await (await db()).get('uploads', ref)) as QueuedUpload | undefined;
          if (!u) throw new ApiError(422, { status: 422, code: 'MISSING_UPLOAD' });
          id = await uploadOne(u);
          fileIds.set(ref, id);
        }
        return id;
      }
      return Object.fromEntries(await Promise.all(Object.entries(body).map(async ([k, v]) => [k, await resolveBody(v, fileIds)] as const)));
    }
    return body;
  }

  async function run(): Promise<FlushResult> {
    const d = await db();
    const result: FlushResult = { sent: 0, failed: 0, offline: false };
    const blocked = new Set<string>();
    const fileIds = new Map<string, string>();
    for (const cmd of await commands()) {
      // Lệnh đã lỗi chặn các lệnh sau của cùng bản ghi để không đảo thứ tự.
      if (cmd.status === 'failed' || blocked.has(cmd.recordKey)) {
        blocked.add(cmd.recordKey);
        continue;
      }
      try {
        const body = cmd.body === undefined ? undefined : await resolveBody(cmd.body, fileIds);
        await d.put('commands', { ...cmd, attempts: cmd.attempts + 1 });
        await api.request(cmd.method, cmd.path, { idempotencyKey: cmd.idempotencyKey, ...(body !== undefined && { body }) });
        await d.delete('commands', cmd.id);
        result.sent++;
      } catch (error) {
        if (error instanceof NetworkError || (error instanceof ApiError && (error.status >= 500 || error.status === 429))) {
          result.offline = true; // dừng, thử lại lần sau, giữ nguyên thứ tự
          break;
        }
        if (error instanceof ApiError) {
          const kind = error.status === 412 || error.status === 409 ? 'conflict' : 'rejected';
          await d.put('commands', { ...cmd, attempts: cmd.attempts + 1, status: 'failed', failure: { kind, httpStatus: error.status, ...(error.code && { code: error.code }) } });
          blocked.add(cmd.recordKey);
          result.failed++;
          continue;
        }
        throw error;
      }
    }
    // Ảnh đã tải xong mà không còn lệnh nào tham chiếu thì dọn khỏi kho.
    const referenced = JSON.stringify((await commands()).map((c) => c.body ?? null));
    for (const u of (await d.getAll('uploads')) as QueuedUpload[]) {
      if (u.fileId && !referenced.includes(u.id)) await d.delete('uploads', u.id);
    }
    emit();
    return result;
  }

  /** Chỉ một lần đồng bộ chạy tại một thời điểm; gọi chồng thì dùng chung kết quả. */
  function flush(): Promise<FlushResult> {
    flushing ??= run().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  async function discard(id: string): Promise<void> {
    await (await db()).delete('commands', id);
    emit();
  }

  /** Bỏ ảnh chưa tải lên khỏi hàng đợi (ảnh đã tải thì giữ, vì lệnh có thể đã tham chiếu). Trả về true nếu đã bỏ. */
  async function discardUpload(id: string): Promise<boolean> {
    const d = await db();
    const u = (await d.get('uploads', id)) as QueuedUpload | undefined;
    if (!u || u.fileId) return false;
    await d.delete('uploads', id);
    emit();
    return true;
  }

  /** Cho phép gửi lại lệnh lỗi sau khi NVVH xem lại (Idempotency-Key giữ nguyên). */
  async function retry(id: string): Promise<void> {
    const d = await db();
    const cmd = (await d.get('commands', id)) as QueuedCommand | undefined;
    if (!cmd) return;
    const { failure: _failure, ...rest } = cmd;
    void _failure;
    await d.put('commands', { ...rest, status: 'pending' });
    emit();
  }

  return {
    enqueue,
    enqueueUpload,
    commands,
    pendingCount,
    flush,
    discard,
    discardUpload,
    retry,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async close() {
      (await dbPromise)?.close();
      dbPromise = null;
    },
  };
}

export type OfflineQueue = ReturnType<typeof createOfflineQueue>;
