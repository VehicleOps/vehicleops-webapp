import { useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';

export interface PhotoItem {
  id: string;
  name: string;
  /** `queued`: đã lưu trên máy, chờ đồng bộ (ngoại tuyến). */
  status: 'uploading' | 'done' | 'failed' | 'queued';
  previewUrl?: string;
}

export interface PhotoPickerProps {
  label: string;
  items: PhotoItem[];
  max: number;
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  onRetry?: (id: string) => void;
  error?: string | undefined;
}

const STATUS_LABEL = { uploading: 'Đang tải lên', done: 'Đã tải lên', failed: 'Tải lên lỗi', queued: 'Đã lưu, chờ đồng bộ' } as const;

/** Lưới ảnh có trạng thái từng ảnh và ô thêm ảnh; việc tải lên do màn gọi quyết định (CLAUDE.md Mục 11.9). */
export function PhotoPicker({ label, items, max, onAdd, onRemove, onRetry, error }: PhotoPickerProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="field">
      <span className="field__label">{label}</span>
      <ul className="photo-grid">
        {items.map((p) => (
          <li key={p.id} className={`photo-grid__item photo-grid__item--${p.status}`}>
            {p.previewUrl ? <img src={p.previewUrl} alt={p.name} /> : <span className="text-small">{p.name}</span>}
            <span className="text-small photo-grid__status">{STATUS_LABEL[p.status]}</span>
            {p.status === 'failed' && onRetry ? (
              <button type="button" className="photo-grid__retry" onClick={() => onRetry(p.id)}>Thử lại</button>
            ) : null}
            <button type="button" className="photo-grid__remove" aria-label={`Xóa ${p.name}`} onClick={() => onRemove(p.id)}>
              <X size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
        {items.length < max ? (
          <li>
            <button type="button" className="photo-grid__add" onClick={() => input.current?.click()}>
              <ImagePlus size={24} aria-hidden="true" />
              <span>Thêm ảnh</span>
            </button>
          </li>
        ) : null}
      </ul>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        aria-label={`Chọn ảnh: ${label}`}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []).slice(0, max - items.length);
          if (files.length) onAdd(files);
          e.target.value = '';
        }}
      />
      {error ? <p className="field__note field__note--error">{error}</p> : null}
    </div>
  );
}
