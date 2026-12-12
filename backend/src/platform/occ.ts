import { problems } from './problem';

export const etagOf = (version: number): string => `"v${version}"`;

// Thiếu If-Match thì 428, lệch phiên bản thì 412 (docs/backend/04 mục 3.2).
export function assertIfMatch(header: string | undefined, currentVersion: number): void {
  if (!header) throw problems.preconditionRequired('Lệnh ghi phải kèm If-Match');
  if (header.trim() !== etagOf(currentVersion)) {
    throw problems.versionConflict('Bản ghi vừa được cập nhật bởi người khác');
  }
}
