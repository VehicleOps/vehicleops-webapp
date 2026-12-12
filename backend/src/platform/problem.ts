// Problem Details (RFC 9457) theo docs/backend/04 mục 4: errors[] chỉ có code và field hoặc target.
export interface ProblemDetail {
  code: string;
  field?: string;
  target?: string;
  [extra: string]: unknown;
}

export class ProblemError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
    readonly errors: ProblemDetail[] = [],
    readonly extra: Record<string, unknown> = {},
    readonly headers: Record<string, string> = {},
  ) {
    super(detail);
  }
}

export const problems = {
  validation: (errors: ProblemDetail[], detail = 'Dữ liệu không hợp lệ') =>
    new ProblemError(400, 'VALIDATION_ERROR', detail, errors),
  unauthenticated: (detail: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
    new ProblemError(401, 'UNAUTHENTICATED', detail, [], extra, headers),
  forbidden: (detail: string, errorCode?: string) =>
    new ProblemError(403, 'FORBIDDEN', detail, errorCode ? [{ code: errorCode }] : []),
  accountLocked: (detail: string, lockedUntil?: Date, retryAfterSeconds?: number) =>
    new ProblemError(403, 'ACCOUNT_LOCKED', detail, [], lockedUntil ? { lockedUntil: lockedUntil.toISOString() } : {}, retryAfterSeconds ? { 'Retry-After': String(Math.ceil(retryAfterSeconds)) } : {}),
  notFound: (detail: string) => new ProblemError(404, 'NOT_FOUND', detail),
  conflict: (code: string, detail: string) => new ProblemError(409, code, detail),
  versionConflict: (detail: string) => new ProblemError(412, 'VERSION_CONFLICT', detail),
  guardFailed: (detail: string, errors: ProblemDetail[]) => new ProblemError(422, 'GUARD_FAILED', detail, errors),
  preconditionRequired: (detail: string) => new ProblemError(428, 'PRECONDITION_REQUIRED', detail),
  rateLimited: (detail: string, retryAfterSeconds: number) =>
    new ProblemError(429, 'RATE_LIMITED', detail, [], {}, { 'Retry-After': String(Math.max(1, Math.ceil(retryAfterSeconds))) }),
};
