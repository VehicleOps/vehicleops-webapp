import * as argon2 from 'argon2';
import type { ProblemDetail } from '../../platform/problem';
import { COMMON_PASSWORDS } from './common-passwords';

// Argon2id theo khuyến nghị OWASP: m = 19 MiB, t = 2, p = 1.
const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
export const MIN_LENGTH = { customer: 8, internal: 15 } as const;
export const MAX_LENGTH = 128;

export const hashPassword = (password: string): Promise<string> => argon2.hash(password, OPTIONS);

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

// Hash giả để đăng nhập tài khoản không tồn tại tốn thời gian như tài khoản có thật.
let dummy: Promise<string> | undefined;
export async function verifyDummy(password: string): Promise<void> {
  dummy ??= hashPassword('vehicleops-dummy-password');
  await verifyPassword(await dummy, password);
}

// Độ dài, danh sách chặn; không bắt buộc tổ hợp ký tự, không đổi định kỳ (C-16, AC-26).
export function passwordErrors(password: string, audience: 'customer' | 'internal', field: string): ProblemDetail[] {
  if (password.length < MIN_LENGTH[audience]) return [{ field, code: 'TOO_SHORT' }];
  if (password.length > MAX_LENGTH) return [{ field, code: 'TOO_LONG' }];
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return [{ field, code: 'TOO_COMMON' }];
  return [];
}
