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

export const bucketOf = (purpose: string): Bucket => (purpose === 'IDENTITY_DOCUMENT' ? 'identity' : 'general');
