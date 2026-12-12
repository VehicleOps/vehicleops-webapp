import type { ArgumentsHost } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { isValidRoleSet, sortByPriority } from '../src/platform/access/roles';
import { loadConfig } from '../src/platform/config';
import { assertIfMatch, etagOf } from '../src/platform/occ';
import { ProblemError, problems } from '../src/platform/problem';
import { ProblemFilter } from '../src/platform/problem.filter';
import { passwordErrors } from '../src/modules/identity/password';
import { assertTestEnvironment } from '../src/test-support/create-app';

const baseEnv = {
  DATABASE_URL: 'postgresql://x', JWT_SIGNING_KEY: 'k'.repeat(32), IDENTITY_DOC_KEY: Buffer.alloc(32).toString('base64'), CORS_ORIGINS: 'http://localhost:5171', CUSTOMER_APP_URL: 'http://localhost:5171', INTERNAL_APP_URL: 'http://localhost:5172',
  S3_ENDPOINT: 'http://localhost:9000', S3_ACCESS_KEY: 'k', S3_SECRET_KEY: 's',
};

describe('cấu hình', () => {
  it('thiếu hoặc sai thì dừng, nêu rõ từng lỗi', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL.*JWT_SIGNING_KEY|JWT_SIGNING_KEY.*DATABASE_URL/s);
    expect(() => loadConfig({ ...baseEnv, JWT_SIGNING_KEY: 'ngắn' })).toThrow(/32 ký tự/);
    expect(() => loadConfig({ ...baseEnv, CORS_ORIGINS: '*' })).toThrow(/không được chứa \*/);
    expect(() => loadConfig({ ...baseEnv, NODE_ENV: 'production' })).toThrow(/SMTP_URL/);
    expect(() => loadConfig({ ...baseEnv, NODE_ENV: 'production', SMTP_URL: 'smtp://x', ENABLE_TEST_SUPPORT: '1' })).toThrow(/ENABLE_TEST_SUPPORT/);
  });

  it('hợp lệ thì có thời hạn refresh mặc định 7 ngày (khách), 12 giờ (nội bộ)', () => {
    expect(loadConfig(baseEnv).refreshTtlHours).toEqual({ customer: 168, internal: 12 });
  });

  it('test-support từ chối chạy ngoài môi trường test', () => {
    const saved = { ...process.env };
    process.env.NODE_ENV = 'production';
    process.env.ENABLE_TEST_SUPPORT = '1';
    expect(() => assertTestEnvironment()).toThrow();
    process.env.NODE_ENV = saved.NODE_ENV;
    process.env.ENABLE_TEST_SUPPORT = saved.ENABLE_TEST_SUPPORT;
  });
});

describe('chính sách mật khẩu (AC-26, C-16)', () => {
  it('khách tối thiểu 8, nội bộ tối thiểu 15, chặn mật khẩu phổ biến, không cần tổ hợp', () => {
    expect(passwordErrors('1234567', 'customer', 'p')).toEqual([{ field: 'p', code: 'TOO_SHORT' }]);
    expect(passwordErrors('khongcokytudacbiet', 'customer', 'p')).toEqual([]);
    expect(passwordErrors('muoi-bon-ky-tu', 'internal', 'p')).toEqual([{ field: 'p', code: 'TOO_SHORT' }]);
    expect(passwordErrors('PASSWORD123', 'customer', 'p')).toEqual([{ field: 'p', code: 'TOO_COMMON' }]);
    expect(passwordErrors('a'.repeat(129), 'customer', 'p')).toEqual([{ field: 'p', code: 'TOO_LONG' }]);
    expect(passwordErrors('a'.repeat(64), 'customer', 'p')).toEqual([]);
  });
});

describe('vai trò (BR-S38)', () => {
  it('chỉ ROM với NVVH, Giám đốc với ROM được kiêm nhiệm', () => {
    expect(isValidRoleSet(['ROM', 'NVVH'])).toBe(true);
    expect(isValidRoleSet(['GIAM_DOC', 'ROM'])).toBe(true);
    expect(isValidRoleSet(['IT_ADMIN', 'ROM'])).toBe(false);
    expect(isValidRoleSet(['IT_ADMIN', 'NVVH'])).toBe(false);
    expect(isValidRoleSet(['GIAM_DOC', 'NVVH'])).toBe(false);
    expect(isValidRoleSet(['GIAM_DOC', 'ROM', 'NVVH'])).toBe(false);
    expect(sortByPriority(['NVVH', 'ROM'])).toEqual(['ROM', 'NVVH']);
  });
});

describe('OCC', () => {
  it('thiếu If-Match 428, lệch 412, khớp thì qua', () => {
    expect(etagOf(3)).toBe('"v3"');
    expect(() => assertIfMatch(undefined, 3)).toThrow(expect.objectContaining({ status: 428 }));
    expect(() => assertIfMatch('"v2"', 3)).toThrow(expect.objectContaining({ status: 412, code: 'VERSION_CONFLICT' }));
    expect(() => assertIfMatch('"v3"', 3)).not.toThrow();
  });
});

function run(error: unknown) {
  const json = vi.fn();
  const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), type: vi.fn().mockReturnThis(), json };
  const host = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
  new ProblemFilter().catch(error, host);
  return { status: (res.status.mock.calls[0] as number[])[0], body: json.mock.calls[0]![0] as Record<string, unknown> };
}

describe('ánh xạ lỗi (P1-3)', () => {
  it('ProblemError giữ mã, errors và header', () => {
    const { status, body } = run(problems.guardFailed('x', [{ code: 'DEPOSIT_NOT_HELD', target: 'deposit' }]));
    expect(status).toBe(422);
    expect(body).toMatchObject({ code: 'GUARD_FAILED', title: 'GUARD_FAILED', errors: [{ code: 'DEPOSIT_NOT_HELD', target: 'deposit' }] });
  });

  it('23P01 của exclusion constraint là 409 SCHEDULE_CONFLICT, không lộ tên ràng buộc', () => {
    const { status, body } = run(new Error('conflicting key value violates exclusion constraint "hold_no_overlap" 23P01'));
    expect(status).toBe(409);
    expect(body.code).toBe('SCHEDULE_CONFLICT');
    expect(JSON.stringify(body)).not.toContain('hold_no_overlap');
  });

  it('trùng khóa duy nhất của tài khoản là 409 ACCOUNT_ALREADY_EXISTS', () => {
    const err = new Prisma.PrismaClientKnownRequestError('x', { code: 'P2002', clientVersion: '6', meta: { target: 'account_email_key' } });
    expect(run(err).body.code).toBe('ACCOUNT_ALREADY_EXISTS');
  });

  it('check_violation của trigger nhóm và lỗi lạ là 500 INTERNAL, không lộ chi tiết', () => {
    for (const e of [new Error('ERROR: 23514 Vehicle chỉ được chuyển sang AVAILABLE khi có đủ giấy tờ'), new Error('select * from secret')]) {
      const { status, body } = run(e);
      expect(status).toBe(500);
      expect(body.code).toBe('INTERNAL');
      expect(JSON.stringify(body)).not.toMatch(/secret|AVAILABLE/);
    }
  });

  it('ProblemError là Error có thể ném', () => {
    expect(problems.notFound('x')).toBeInstanceOf(ProblemError);
  });
});
