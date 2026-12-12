export const normalizePhone = (v: string): string => v.replace(/[\s.-]/g, '').replace(/^\+84/, '0');
export const normalizeEmail = (v: string): string => v.trim().toLowerCase();

export type Identifier = { kind: 'email'; value: string } | { kind: 'phone'; value: string };

export const parseIdentifier = (raw: string): Identifier =>
  raw.includes('@') ? { kind: 'email', value: normalizeEmail(raw) } : { kind: 'phone', value: normalizePhone(raw.trim()) };

export const isValidPhone = (normalized: string): boolean => /^0\d{9}$/.test(normalized);
