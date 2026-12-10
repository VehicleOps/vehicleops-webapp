import { compressImage } from '@vehicleops/ui';
import { internalApi } from '@vehicleops/internal-auth';
import type { UploadTicket } from './types';

export type UploadPurpose = 'INCIDENT_PHOTO' | 'INSPECTION_PHOTO' | 'SIGNATURE' | 'IDENTITY_DOCUMENT';

/** Xin vé tải lên, `PUT` thẳng lên kho, trả mã tệp (Mục 11.9). Cần mạng. */
export async function uploadFile(original: Blob, purpose: UploadPurpose): Promise<string> {
  const file = purpose === 'SIGNATURE' ? original : await compressImage(original);
  const ticket = (await internalApi.post<UploadTicket>('/uploads', { body: { purpose, contentType: file.type || 'image/png', sizeBytes: file.size } })).data;
  const res = await fetch(ticket.uploadUrl, { method: ticket.method, headers: ticket.headers, body: file });
  if (!res.ok) throw new Error(`Tải tệp lên thất bại (${res.status})`);
  return ticket.fileId;
}
