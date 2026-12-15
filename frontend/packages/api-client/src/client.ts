import { ApiError, NetworkError, type ProblemBody } from './error';
import { startEventStream, type StreamOptions } from './events';

export interface ApiClientOptions {
  /** Ví dụ `/api/v1` hoặc `http://localhost:3000/api/v1`. */
  baseUrl: string;
  /** Access token hiện tại. Token chỉ nằm trong bộ nhớ, không lưu localStorage (Mục 11.1). */
  getAccessToken: () => string | null;
  /**
   * Gọi khi nhận 401. Trả access token mới hoặc null nếu refresh thất bại.
   * Cookie refresh là httpOnly nên client không đọc được; nơi gọi tự định nghĩa lệnh refresh.
   */
  refresh: () => Promise<string | null>;
  /** Gọi khi phiên không còn cứu được (refresh thất bại): chuyển về trang đăng nhập của phân hệ. */
  onUnauthenticated: () => void;
  fetchImpl?: typeof fetch;
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** ETag đã đọc của bản ghi. Mọi thao tác ghi lên bản ghi có phiên bản phải gửi (Mục 11.3). */
  ifMatch?: string;
  /** Sinh một lần khi người dùng bấm lần đầu, giữ nguyên khi thử lại. */
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Dùng no-store khi dữ liệu liên quan có thể thay đổi mà ETag của bản ghi chính vẫn giữ nguyên. */
  cache?: RequestCache;
  /** Bỏ qua Bearer và refresh cho endpoint công khai hoặc endpoint đăng nhập. */
  anonymous?: boolean;
}

export interface ApiResponse<T> {
  status: number;
  data: T;
  etag: string | null;
  /** Với 202: URL theo dõi kết quả (Mục 11.5). */
  location: string | null;
  retryAfterSeconds: number | null;
}

export const REFRESH_LOCK = 'vehicleops-refresh';

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds : undefined;
}

export function createApiClient(options: ApiClientOptions) {
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  // Các yêu cầu đồng thời nhận 401 chờ chung một lần refresh (Mục 11.1).
  let refreshing: Promise<string | null> | null = null;

  // D-22: máy chủ thu hồi cả họ phiên khi refresh token đã thay bị dùng lại, nên các tab cùng origin
  // (dùng chung cookie) phải refresh lần lượt; tab đến sau gửi cookie mới mà tab trước vừa nhận.
  async function refreshAcrossTabs(): Promise<string | null> {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    return locks ? await locks.request(REFRESH_LOCK, () => options.refresh()) : options.refresh();
  }

  function refreshOnce(): Promise<string | null> {
    refreshing ??= refreshAcrossTabs().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  function buildUrl(path: string, query: RequestOptions['query']): string {
    const url = `${options.baseUrl.replace(/\/$/, '')}${path}`;
    if (!query) return url;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return qs ? `${url}?${qs}` : url;
  }

  async function send(method: string, path: string, opts: RequestOptions, token: string | null) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token && !opts.anonymous) headers.Authorization = `Bearer ${token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.ifMatch) headers['If-Match'] = opts.ifMatch;
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    try {
      return await doFetch(buildUrl(path, opts.query), {
        method,
        headers,
        credentials: 'include',
        ...(opts.cache && { cache: opts.cache }),
        ...(opts.body !== undefined && { body: JSON.stringify(opts.body) }),
        ...(opts.signal && { signal: opts.signal }),
      });
    } catch (cause) {
      if (opts.signal?.aborted) throw cause;
      throw new NetworkError(cause);
    }
  }

  async function toError(res: Response): Promise<ApiError> {
    let body: ProblemBody | undefined;
    try {
      body = (await res.json()) as ProblemBody;
    } catch {
      body = undefined;
    }
    return new ApiError(res.status, body, parseRetryAfter(res.headers.get('Retry-After')));
  }

  async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<ApiResponse<T>> {
    let res = await send(method, path, opts, options.getAccessToken());

    if (res.status === 401 && !opts.anonymous) {
      const token = await refreshOnce();
      if (!token) {
        options.onUnauthenticated();
        throw await toError(res);
      }
      res = await send(method, path, opts, token);
      if (res.status === 401) {
        options.onUnauthenticated();
        throw await toError(res);
      }
    }

    if (!res.ok) throw await toError(res);

    const text = res.status === 204 ? '' : await res.text();
    return {
      status: res.status,
      data: (text ? JSON.parse(text) : undefined) as T,
      etag: res.headers.get('ETag'),
      location: res.headers.get('Location'),
      retryAfterSeconds: parseRetryAfter(res.headers.get('Retry-After')) ?? null,
    };
  }

  return {
    request,
    get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, opts),
    post: <T>(path: string, opts?: RequestOptions) => request<T>('POST', path, opts),
    put: <T>(path: string, opts?: RequestOptions) => request<T>('PUT', path, opts),
    patch: <T>(path: string, opts?: RequestOptions) => request<T>('PATCH', path, opts),
    delete: <T>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, opts),
    /** Mở luồng sự kiện đẩy (Mục 11.7) dùng chung token và cơ chế refresh của client. Trả hàm đóng luồng. */
    subscribe: (path: string, handlers: Pick<StreamOptions, 'onEvent' | 'onState' | 'maxFailures' | 'pollMs' | 'retryBaseMs'>) =>
      startEventStream({
        url: buildUrl(path, undefined),
        getToken: options.getAccessToken,
        refresh: refreshOnce,
        ...(options.fetchImpl && { fetchImpl: options.fetchImpl }),
        ...handlers,
      }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
