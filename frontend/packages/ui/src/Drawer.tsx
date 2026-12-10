import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { trapTab } from './focusTrap';

export interface DrawerProps {
  title: string;
  children: ReactNode;
  /** Hai nút ở chân ngăn kéo: nút chính ngoài cùng bên phải. */
  footer: ReactNode;
  onClose: () => void;
}

/**
 * Ngăn kéo phải rộng 480 px trên máy tính, toàn màn (bottom sheet) trên điện thoại (CLAUDE.md Mục 10.2).
 * Escape hoặc bấm nền mờ để đóng.
 */
export function Drawer({ title, children, footer, onClose }: DrawerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    // Chỉ đưa tiêu điểm vào ngăn kéo lúc mở, không mỗi lần vẽ lại (sẽ cắt ngang việc gõ).
    const opener = document.activeElement;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      trapTab(e, ref.current);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  return (
    <div className="scrim scrim--end" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="drawer" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header className="drawer__head">
          <h2 className="text-h2" style={{ margin: 0 }}>{title}</h2>
          <button type="button" className="drawer__close" aria-label="Đóng" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="drawer__body">{children}</div>
        <footer className="drawer__foot">{footer}</footer>
      </div>
    </div>
  );
}
