import type { ApiRole } from '../../platform/access/roles';
import type { Bucket } from '../../platform/storage';

export const CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// Mục đích người dùng được tải lên, theo vai trò. CONTRACT do máy chủ sinh.
export const UPLOAD_PURPOSES = ['INSPECTION_PHOTO', 'SIGNATURE', 'INCIDENT_PHOTO', 'GARAGE_PHOTO', 'IDENTITY_DOCUMENT'] as const;
export const UPLOADERS: Record<(typeof UPLOAD_PURPOSES)[number], ApiRole[]> = {
  INSPECTION_PHOTO: ['NVVH'],
  SIGNATURE: ['NVVH'],
  INCIDENT_PHOTO: ['CUSTOMER', 'NVVH'],
  GARAGE_PHOTO: ['NVVH'],
  IDENTITY_DOCUMENT: ['NVVH'],
};

const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  'application/pdf': (b) => b.toString('latin1', 0, 5) === '%PDF-',
};
// Loại khai báo lúc xin URL phải đúng với nội dung đã tải lên.
export const matchesContentType = (body: Buffer, contentType: string): boolean => SIGNATURES[contentType]?.(body) ?? false;

export const bucketOf = (purpose: string): Bucket => (purpose === 'IDENTITY_DOCUMENT' ? 'identity' : 'general');
