import { describeProblem, type ErrorPresentation } from '@vehicleops/domain';

/** Một lỗi theo trường trong `errors[]` của Problem Details (400). */
export interface FieldError {
  field: string;
  /** Mock và API hiện trả `code`; `message` chỉ có khi back-end thật gửi kèm. */
  message?: string;
  code?: string;
  /** Trường bổ sung của từng mã lỗi, ví dụ `orderIds` của `ACTIVE_ORDERS_EXIST`. */
  [key: string]: unknown;
}

/** Thân Problem Details mà API trả (CLAUDE.md Mục 12.1). Các trường ngoài danh sách được giữ trong `extra`. */
export interface ProblemBody {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  errors?: FieldError[];
  [key: string]: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly detail: string | undefined;
  readonly fieldErrors: FieldError[];
  readonly retryAfterSeconds: number | undefined;
  readonly body: ProblemBody | undefined;

  constructor(
    status: number,
    body: ProblemBody | undefined,
    retryAfterSeconds?: number,
  ) {
    super(body?.detail ?? body?.title ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = body?.code;
    this.detail = body?.detail;
    this.fieldErrors = body?.errors ?? [];
    this.retryAfterSeconds = retryAfterSeconds;
    this.body = body;
  }

  /** Cách giao diện nên xử lý lỗi này (Mục 13.1). */
  get presentation(): ErrorPresentation {
    return describeProblem({
      status: this.status,
      ...(this.code !== undefined && { code: this.code }),
      ...(this.retryAfterSeconds !== undefined && { retryAfterSeconds: this.retryAfterSeconds }),
    });
  }
}

/** Lỗi mạng hoặc máy chủ không trả được HTTP. Giao diện hiện mẫu "Mất kết nối". */
export class NetworkError extends Error {
  constructor(cause?: unknown) {
    super('Không kết nối được tới máy chủ');
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

/**
 * Chính sách thử lại cho truy vấn: lỗi 4xx đã rõ nguyên nhân (403, 404, 409, 412, 422...) không thử lại,
 * vì lặp lại chỉ thêm tải và làm chậm thông báo. Chỉ thử lại lỗi mạng, 5xx, 408 và 429 (tối đa 3 lần như mặc định).
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) return false;
  return failureCount < 3;
}
