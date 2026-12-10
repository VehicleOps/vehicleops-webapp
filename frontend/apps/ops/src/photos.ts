import { useCallback, useRef, useState } from 'react';
import type { PhotoItem } from '@vehicleops/ui';
import { uploadFile } from './upload';
import type { UploadPurpose } from './upload';

interface Entry extends PhotoItem { file: File; fileId?: string }

/** Ảnh tải lên song song, mỗi ảnh có trạng thái riêng. Dùng cho màn cần mạng (giấy tờ, TN-06). */
export function usePhotoUploads(purpose: UploadPurpose) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const counter = useRef(0);
  const patch = useCallback((id: string, change: Partial<Entry>) => setEntries((l) => l.map((e) => (e.id === id ? { ...e, ...change } : e))), []);
  const start = useCallback((id: string, file: File) => {
    patch(id, { status: 'uploading' });
    uploadFile(file, purpose).then((fileId) => patch(id, { status: 'done', fileId }), () => patch(id, { status: 'failed' }));
  }, [patch, purpose]);
  const add = useCallback((files: File[]) => {
    const created = files.map((file): Entry => {
      const previewUrl = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : undefined;
      return { id: `photo-${++counter.current}`, name: file.name, status: 'uploading', file, ...(previewUrl && { previewUrl }) };
    });
    setEntries((l) => [...l, ...created]);
    for (const e of created) start(e.id, e.file);
  }, [start]);
  const remove = useCallback((id: string) => setEntries((l) => l.filter((e) => e.id !== id)), []);
  const retry = useCallback((id: string) => { const e = entries.find((x) => x.id === id); if (e) start(id, e.file); }, [entries, start]);
  return {
    items: entries as PhotoItem[], add, remove, retry,
    fileIds: entries.filter((e) => e.status === 'done' && e.fileId).map((e) => e.fileId as string),
    busy: entries.some((e) => e.status === 'uploading'),
    hasFailed: entries.some((e) => e.status === 'failed'),
  };
}
