/**
 * Luồng Server-Sent Events (CLAUDE.md Mục 11.7). `EventSource` không gửi được header `Authorization`,
 * nên đọc luồng bằng `fetch` và tự phân tích `text/event-stream`.
 * Sự kiện chỉ báo "có thay đổi"; nơi nhận làm mới truy vấn liên quan, không lấy dữ liệu từ sự kiện.
 */
export interface ServerEvent {
  id: string | null;
  type: string;
  data: string;
}

/** `connected`: luồng đang mở. `reconnecting`: đang nối lại. `polling`: luồng đứt quá số lần cho phép, chuyển sang hỏi lại định kỳ. */
export type StreamState = 'connected' | 'reconnecting' | 'polling';

export interface StreamOptions {
  url: string;
  getToken: () => string | null;
  /** Gọi khi nhận 401: trả token mới hoặc null. */
  refresh: () => Promise<string | null>;
  onEvent: (event: ServerEvent) => void;
  onState?: (state: StreamState) => void;
  fetchImpl?: typeof fetch;
  /** Số lần mất kết nối liên tiếp trước khi chuyển sang hỏi lại định kỳ (mặc định 3). */
  maxFailures?: number;
  /** Chu kỳ hỏi lại khi luồng đứt (mặc định 60 giây). */
  pollMs?: number;
  /** Độ trễ nối lại cơ bản, tăng gấp đôi sau mỗi lần thất bại, tối đa 30 giây (mặc định 1 giây). */
  retryBaseMs?: number;
}

/** Bộ phân tích `text/event-stream`: nhận từng đoạn văn bản, gọi `onEvent` khi gặp dòng trống kết thúc sự kiện. */
export function createSseParser(onEvent: (event: ServerEvent) => void) {
  let buffer = '';
  let id: string | null = null;
  let type = 'message';
  let data: string[] = [];
  const dispatch = () => {
    if (data.length > 0) onEvent({ id, type, data: data.join('\n') });
    type = 'message';
    data = [];
  };
  return {
    feed(chunk: string) {
      buffer += chunk;
      let newline: number;
      while ((newline = buffer.search(/\r\n|\n|\r/)) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(buffer.startsWith('\r\n', newline) ? newline + 2 : newline + 1);
        if (line === '') dispatch();
        else if (line.startsWith(':')) continue;
        else {
          const colon = line.indexOf(':');
          const field = colon < 0 ? line : line.slice(0, colon);
          const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
          if (field === 'id') id = value;
          else if (field === 'event') type = value;
          else if (field === 'data') data.push(value);
        }
      }
    },
  };
}

/** Mở luồng và giữ nó sống: nối lại tự động với `Last-Event-ID`. Trả hàm đóng luồng. */
export function startEventStream(options: StreamOptions): () => void {
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const maxFailures = options.maxFailures ?? 3;
  const pollMs = options.pollMs ?? 60_000;
  const retryBase = options.retryBaseMs ?? 1000;
  const controller = new AbortController();
  let stopped = false;
  let failures = 0;
  let lastId: string | null = null;
  let poller: ReturnType<typeof setInterval> | null = null;

  const startPolling = () => {
    if (poller) return;
    options.onState?.('polling');
    // Làm mới ngay: mọi thay đổi trong lúc luồng đứt phải hiện trước mốc 60 giây, không chờ chu kỳ đầu tiên.
    options.onEvent({ id: null, type: 'poll', data: '' });
    poller = setInterval(() => options.onEvent({ id: null, type: 'poll', data: '' }), pollMs);
  };
  const stopPolling = () => {
    if (poller) clearInterval(poller);
    poller = null;
  };
  const wait = (ms: number) => new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    controller.signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
  });

  async function connect(token: string | null): Promise<'ok' | 'unauthorized'> {
    const headers: Record<string, string> = { Accept: 'text/event-stream' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (lastId) headers['Last-Event-ID'] = lastId;
    const res = await doFetch(options.url, { headers, credentials: 'include', signal: controller.signal });
    if (res.status === 401) return 'unauthorized';
    if (!res.ok || !res.body) throw new Error(`Luồng sự kiện trả ${res.status}`);
    failures = 0;
    stopPolling();
    options.onState?.('connected');
    const parser = createSseParser((e) => {
      if (e.id) lastId = e.id;
      options.onEvent(e);
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.feed(decoder.decode(value, { stream: true }));
    }
    return 'ok';
  }

  void (async () => {
    while (!stopped) {
      try {
        let result = await connect(options.getToken());
        if (result === 'unauthorized') {
          const token = await options.refresh();
          if (!token) throw new Error('Phiên hết hạn');
          result = await connect(token);
          if (result === 'unauthorized') throw new Error('Phiên hết hạn');
        }
      } catch {
        if (stopped) return;
      }
      if (stopped) return;
      failures += 1;
      if (failures >= maxFailures) startPolling();
      else options.onState?.('reconnecting');
      await wait(Math.min(30_000, retryBase * 2 ** Math.min(failures, 5)));
    }
  })();

  return () => {
    stopped = true;
    controller.abort();
    stopPolling();
  };
}
