import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

export interface PopoverProps {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
}

/**
 * Lớp nổi không chặn nền (QT-11b/c). Máy tính: bảng nổi góc dưới phải khung nhìn; điện thoại: bottom sheet.
 * Escape để đóng.
 */
export function Popover({ title, children, footer, onClose }: PopoverProps) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="popover" role="dialog" aria-label={title}>
      <div className="row row--between">
        <h3 className="text-title" style={{ margin: 0 }}>{title}</h3>
        <button type="button" className="btn btn--ghost btn--md" onClick={onClose}>Đóng</button>
      </div>
      <div className="stack">{children}</div>
      {footer ? <div className="popover__footer">{footer}</div> : null}
    </div>
  );
}
