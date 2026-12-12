import { createHash } from 'node:crypto';
import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { Clock } from './clock';
import { Database } from './database';
import { ProblemError, problems } from './problem';
import { currentRequest } from './request-context';

const META = 'idempotent';
const TTL_MS = 24 * 3600 * 1000;
const REPLAYED_HEADERS = ['ETag', 'Location', 'Retry-After'];

// required: lệnh bắt buộc có khóa (docs/backend/04 mục 3.3); không required thì khóa là tùy chọn nhưng được tôn trọng.
export const Idempotent = (options: { required?: boolean } = {}) => SetMetadata(META, options);

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

interface Stored {
  route: string;
  fingerprint: string;
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const options = this.reflector.get<{ required?: boolean } | undefined>(META, context.getHandler());
    if (!options) return next.handle();

    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const key = req.header('idempotency-key')?.trim();
    if (!key) {
      if (options.required) throw problems.validation([{ field: 'Idempotency-Key', code: 'REQUIRED' }]);
      return next.handle();
    }
    if (key.length > 100) throw problems.validation([{ field: 'Idempotency-Key', code: 'TOO_LONG' }]);
    const accountId = currentRequest()?.actorId;
    if (!accountId) return next.handle();

    const route = `${req.method} ${String((req.route as { path?: string } | undefined)?.path ?? req.path)}`.slice(0, 300);
    const fingerprint = createHash('sha256').update(stable({ b: req.body, p: req.params, q: req.query })).digest('hex');

    const outcome = this.db.run(async (tx) => {
      // Khóa, lệnh và phản hồi đã lưu chung một giao dịch: lệnh hủy thì khóa cũng hủy.
      const now = this.clock.now();
      await tx.idempotencyRecord.deleteMany({ where: { account_id: accountId, key, expires_at: { lt: now } } });
      const claimed = await tx.$executeRaw`
        INSERT INTO idempotency_record (account_id, route, key, fingerprint, created_at, expires_at)
        VALUES (${accountId}::uuid, ${route}, ${key}, ${fingerprint}, ${now}, ${new Date(now.getTime() + TTL_MS)})
        ON CONFLICT (key, account_id) DO NOTHING`;
      const where = { key_account_id: { key, account_id: accountId } };
      if (claimed === 0) {
        // Yêu cầu trùng khóa chạy cùng lúc đã chờ khóa dòng tới khi yêu cầu đầu cam kết nên thấy bản ghi hoàn chỉnh.
        const row = await tx.idempotencyRecord.findUniqueOrThrow({ where });
        return { replay: true as const, stored: { route: row.route, fingerprint: row.fingerprint, statusCode: row.status_code!, headers: row.headers as Record<string, string>, body: row.body } satisfies Stored };
      }
      const body: unknown = await lastValueFrom(next.handle(), { defaultValue: undefined });
      const headers: Record<string, string> = {};
      for (const h of REPLAYED_HEADERS) {
        const v = res.getHeader(h);
        if (typeof v === 'string') headers[h] = v;
      }
      await tx.idempotencyRecord.update({ where, data: { status_code: res.statusCode, headers, body: (body ?? null) as never } });
      return { replay: false as const, body };
    });

    return from(
      outcome.then((r) => {
        if (!r.replay) return r.body;
        if (r.stored.route !== route || r.stored.fingerprint !== fingerprint) {
          throw new ProblemError(422, 'IDEMPOTENCY_KEY_REUSED', 'Khóa Idempotency-Key đã dùng cho yêu cầu khác', [{ code: 'IDEMPOTENCY_KEY_REUSED', target: 'Idempotency-Key' }]);
        }
        return this.replay(res, r.stored);
      }),
    );
  }

  private replay(res: Response, stored: Stored): unknown {
    res.status(stored.statusCode);
    for (const [k, v] of Object.entries(stored.headers)) res.setHeader(k, v);
    res.setHeader('Idempotent-Replayed', 'true');
    return stored.body ?? undefined;
  }
}
