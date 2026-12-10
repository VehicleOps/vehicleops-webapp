import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { Button } from '@vehicleops/ui';
import { ErrorBanner } from './ErrorBanner';

/**
 * Danh sách ảnh bằng chứng. Tệp riêng tư nên xin URL ký sẵn (sống 5 phút) mỗi lần mở ảnh và không lưu lại (Mục 19.16).
 */
export function FilePhotos({ fileIds, label = 'Ảnh' }: { fileIds: string[]; label?: string }) {
  const [shown, setShown] = useState<{ id: string; url: string } | null>(null);
  const open = useMutation({
    mutationFn: async (id: string) => ({ id, url: (await internalApi.get<{ downloadUrl: string }>(`/files/${id}`)).data.downloadUrl }),
    onSuccess: setShown,
  });
  if (fileIds.length === 0) return <p className="text-muted" style={{ margin: 0 }}>Không có ảnh đính kèm.</p>;
  return (
    <div className="stack" style={{ gap: 'var(--space-2)' }}>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {fileIds.map((id, n) => (
          <Button key={id} kind="secondary" loading={open.isPending && open.variables === id} loadingLabel="Đang mở..." onClick={() => open.mutate(id)}>{label} {n + 1}</Button>
        ))}
      </div>
      <ErrorBanner error={open.error} />
      {shown ? (
        <figure style={{ margin: 0 }}>
          <img src={shown.url} alt={`${label} ${fileIds.indexOf(shown.id) + 1}`} style={{ maxWidth: '100%', borderRadius: 'var(--radius-md)' }} />
          <Button kind="ghost" onClick={() => setShown(null)}>Đóng ảnh</Button>
        </figure>
      ) : null}
    </div>
  );
}
