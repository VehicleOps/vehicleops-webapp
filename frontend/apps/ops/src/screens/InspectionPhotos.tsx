import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button } from '@vehicleops/ui';

export function InspectionPhotos({ ids, label }: { ids: string[]; label: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const id = selected && ids.includes(selected) ? selected : null;
  const photo = useQuery({
    queryKey: ['inspection-photo', id], enabled: !!id, gcTime: 0, staleTime: 0, retry: false,
    queryFn: async () => (await internalApi.get<{ downloadUrl: string }>(`/files/${id}`)).data.downloadUrl,
  });
  if (!ids.length) return <>0 ảnh</>;
  return (
    <div className="stack">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {ids.map((file, n) => (
          <Button key={file} kind="secondary" aria-label={`Xem ảnh ${n + 1} · ${label}`} onClick={() => {
            setBroken(false);
            if (id === file) void photo.refetch();
            else setSelected(file);
          }}>Ảnh {n + 1}</Button>
        ))}
      </div>
      {id && <>
        {photo.isFetching ? 'Đang tải ảnh…' : photo.isError || broken ? <Banner tone="warning">Không mở được ảnh. Chọn lại ảnh để thử lại.</Banner>
          : photo.data && <img src={photo.data} alt={`${label} · Ảnh ${ids.indexOf(id) + 1}`} onError={() => setBroken(true)} style={{ maxWidth: '100%' }} />}
        <Button kind="ghost" onClick={() => setSelected(null)}>Đóng ảnh</Button>
      </>}
    </div>
  );
}
