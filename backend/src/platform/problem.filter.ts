import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { ProblemError } from './problem';
import { currentRequest } from './request-context';

const TITLES: Record<number, string> = {
  400: 'VALIDATION_ERROR', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND',
  412: 'VERSION_CONFLICT', 422: 'GUARD_FAILED', 428: 'PRECONDITION_REQUIRED', 429: 'RATE_LIMITED',
};

// Tên ràng buộc duy nhất của CSDL -> mã nghiệp vụ. Ràng buộc lạ là lỗi lập trình, không lộ tên ra ngoài.
const UNIQUE_TO_CODE: Record<string, string> = {
  account_email_key: 'ACCOUNT_ALREADY_EXISTS',
  account_phone_key: 'ACCOUNT_ALREADY_EXISTS',
};

function sqlStateOf(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return '23505';
    const meta = error.meta as { code?: string } | undefined;
    if (error.code === 'P2010' && meta?.code) return meta.code;
  }
  const message = error instanceof Error ? error.message : '';
  return /\b(23P01|23514|23505|55P03)\b/.exec(message)?.[1] ?? null;
}

function uniqueConstraintOf(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = error.meta?.target;
    const name = Array.isArray(target) ? target.join('_') : typeof target === 'string' ? target : '';
    return /^[a-z_]+_key$/.test(name) ? name : name ? `${name.split('_').slice(0, -1).join('_')}` : null;
  }
  const match = /unique constraint "?([\w]+)"?/i.exec(error instanceof Error ? error.message : '');
  return match?.[1] ?? null;
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('Problem');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const problem = this.toProblem(exception);
    for (const [k, v] of Object.entries(problem.headers)) res.setHeader(k, v);
    res
      .status(problem.status)
      .type('application/problem+json')
      .json({
        type: `https://vehicleops.local/problems/${problem.code.toLowerCase().replace(/_/g, '-')}`,
        title: TITLES[problem.status] ?? problem.code,
        status: problem.status,
        code: problem.code,
        detail: problem.message,
        ...(problem.errors.length > 0 && { errors: problem.errors }),
        ...problem.extra,
      });
  }

  private toProblem(exception: unknown): ProblemError {
    if (exception instanceof ProblemError) return exception;
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status === 404) return new ProblemError(404, 'NOT_FOUND', 'Không tìm thấy đường dẫn');
      if (status === 503) return new ProblemError(503, 'UNAVAILABLE', 'Dịch vụ chưa sẵn sàng');
      if (status === 413) return new ProblemError(400, 'VALIDATION_ERROR', 'Dữ liệu gửi lên quá lớn');
      if (status < 500) return new ProblemError(status === 405 ? 405 : 400, status === 405 ? 'METHOD_NOT_ALLOWED' : 'VALIDATION_ERROR', 'Yêu cầu không hợp lệ');
    }
    const state = sqlStateOf(exception);
    if (state === '23505') {
      const code = UNIQUE_TO_CODE[uniqueConstraintOf(exception) ?? ''];
      if (code) return new ProblemError(409, code, 'Thông tin đã được dùng');
    }
    if (state === '23P01') return new ProblemError(409, 'SCHEDULE_CONFLICT', 'Lịch vừa thay đổi, không còn trống như trước');
    if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2025') {
      return new ProblemError(404, 'NOT_FOUND', 'Không tìm thấy bản ghi');
    }
    // Trigger kiểm của nhóm báo check_violation nghĩa là ứng dụng đã bỏ sót một kiểm tra trước: lỗi lập trình.
    this.log(exception, state);
    return new ProblemError(500, 'INTERNAL', 'Lỗi hệ thống, hãy thử lại sau');
  }

  private log(exception: unknown, state: string | null): void {
    const requestId = currentRequest()?.requestId;
    const error = exception instanceof Error ? exception : new Error(String(exception));
    this.logger.error(JSON.stringify({ requestId, sqlState: state, name: error.name, message: error.message.slice(0, 500) }), error.stack);
  }
}
