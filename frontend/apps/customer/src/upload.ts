import { compressImage } from '@vehicleops/ui';
import { api } from './api/client';
import type { UploadTicket } from './api/types';

export type UploadPurpose = 'INCIDENT_PHOTO' | 'INSPECTION_PHOTO' | 'SIGNATURE' | 'IDENTITY_DOCUMENT';

/**
 * Tải một tệp: xin vé tải lên (`POST /uploads`), `PUT` thẳng lên kho rồi trả mã tệp để gắn vào lệnh nghiệp vụ
 * (CLAUDE.md Mục 11.9). Ảnh được nén về cạnh dài 1600 px, JPEG 0,8 trước khi tải; chữ ký giữ nguyên.
 */
export async function uploadFile(original: File, purpose: UploadPurpose): Promise<string> {
  const file = purpose === 'SIGNATURE' ? original : await compressImage(original);
  const ticket = (
    await api.post<UploadTicket>('/uploads', { body: { purpose, contentType: file.type, sizeBytes: file.size } })
  ).data;
  const res = await fetch(ticket.uploadUrl, { method: ticket.method, headers: ticket.headers, body: file });
  if (!res.ok) throw new Error(`Tải tệp lên thất bại (${res.status})`);
  return ticket.fileId;
}
