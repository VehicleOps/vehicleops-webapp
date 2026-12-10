import { useCallback, useRef, useState } from 'react';
import type { PhotoItem } from '@vehicleops/ui';
import { uploadFile } from './upload';
import type { UploadPurpose } from './upload';

interface Entry extends PhotoItem {
  file: File;
  fileId?: string;
}

/** Danh sách ảnh tải lên song song, mỗi ảnh có trạng thái riêng (KH-16 mục 6). */
export function usePhotoUploads(purpose: UploadPurpose) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const counter = useRef(0);

  const patch = useCallback((id: string, change: Partial<Entry>) => {
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...change } : e)));
  }, []);

  const start = useCallback(
    (id: string, file: File) => {
      patch(id, { status: 'uploading' });
      uploadFile(file, purpose)
        .then((fileId) => patch(id, { status: 'done', fileId }))
        .catch(() => patch(id, { status: 'failed' }));
    },
    [patch, purpose],
  );

  const add = useCallback(
    (files: File[]) => {
      const created = files.map((file): Entry => {
        const id = `photo-${++counter.current}`;
        const previewUrl = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : undefined;
        return { id, name: file.name, status: 'uploading', file, ...(previewUrl && { previewUrl }) };
      });
      setEntries((list) => [...list, ...created]);
      for (const e of created) start(e.id, e.file);
    },
    [start],
  );

  const remove = useCallback((id: string) => setEntries((list) => list.filter((e) => e.id !== id)), []);
  const retry = useCallback((id: string) => {
    const entry = entries.find((e) => e.id === id);
    if (entry) start(id, entry.file);
  }, [entries, start]);

  return {
    items: entries as PhotoItem[],
    add,
    remove,
    retry,
    fileIds: entries.filter((e) => e.status === 'done' && e.fileId).map((e) => e.fileId as string),
    busy: entries.some((e) => e.status === 'uploading'),
    hasFailed: entries.some((e) => e.status === 'failed'),
  };
}
