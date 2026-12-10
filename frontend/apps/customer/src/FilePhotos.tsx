import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Banner, Button } from '@vehicleops/ui';
import { api } from './api/client';

/**
 * Ảnh trong biên bản của đơn mình. Tệp riêng tư nên xin URL ký sẵn (sống 5 phút) mỗi lần mở ảnh và không lưu lại (Mục 19.16, 19.28).
 */
export function FilePhotos({ fileIds, label = 'Ảnh' }: { fileIds: string[]; label?: string }) {
  const [shown, setShown] = useState<{ id: string; url: string } | null>(null);
  const open = useMutation({
    mutationFn: async (id: string) => ({ id, url: (await api.get<{ downloadUrl: string }>(`/files/${id}`)).data.downloadUrl }),
    onSuccess: setShown,
  });
  if (fileIds.length === 0) return null;
  return (
    <div className="stack" style={{ gap: 'var(--space-2)' }}>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {fileIds.map((id, n) => (
          <Button key={id} kind="secondary" loading={open.isPending && open.variables === id} loadingLabel="Đang mở..." onClick={() => open.mutate(id)}>{label} {n + 1}</Button>
        ))}
      </div>
      {open.isError ? <Banner tone="warning">Không mở được ảnh. Thử lại sau.</Banner> : null}
      {shown ? (
        <figure style={{ margin: 0 }}>
          <img src={shown.url} alt={`${label} ${fileIds.indexOf(shown.id) + 1}`} style={{ maxWidth: '100%', borderRadius: 'var(--radius-md)' }} />
          <Button kind="ghost" onClick={() => setShown(null)}>Đóng ảnh</Button>
        </figure>
      ) : null}
    </div>
  );
}
