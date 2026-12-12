import { createCipheriv, createHmac, hkdfSync } from 'node:crypto';

export const normalizeDocNumber = (v: string): string => v.replace(/[\s.-]/g, '').toUpperCase();
export const isValidDocNumber = (normalized: string): boolean => /^[A-Z0-9]{6,20}$/.test(normalized);
export const maskDocNumber = (normalized: string): string => `${'*'.repeat(normalized.length - 4)}${normalized.slice(-4)}`;

const subKey = (key: Buffer, use: 'enc' | 'mac'): Buffer => Buffer.from(hkdfSync('sha256', key, '', `identity-doc:${use}`, 32));

// Mã hóa tất định kiểu SIV (D-40): cùng số cho cùng bản mã nên tìm được theo số mà không cần cột băm.
// IV suy từ chính số nên chỉ lặp khi số lặp. Tiền tố v1 để đổi khóa sau này.
export function encryptDocNumber(key: Buffer, normalized: string): string {
  const iv = createHmac('sha256', subKey(key, 'mac')).update(normalized).digest().subarray(0, 12);
  const cipher = createCipheriv('aes-256-gcm', subKey(key, 'enc'), iv);
  const body = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  return `v1:${Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64')}`;
}
