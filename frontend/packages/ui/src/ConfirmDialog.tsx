import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { trapTab } from './focusTrap';

export interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** `danger` cho thao tác không đảo ngược (CLAUDE.md Mục 7.0). */
  kind?: 'primary' | 'danger';
  cancelLabel?: string;
  pending?: boolean;
  /** Tắt nút xác nhận khi dữ liệu trong hộp thoại (ví dụ lý do) chưa đủ. */
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Hộp thoại xác nhận rộng 327 px; Escape hoặc bấm nền mờ để huỷ. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  kind = 'primary',
  cancelLabel = 'Quay lại',
  pending = false,
  disabled = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Giữ bản mới nhất của callback trong ref để không gắn lại sự kiện, và chỉ đặt tiêu điểm một lần khi mở:
  // nếu không, mỗi lần màn cha vẽ lại (gõ vào ô trong hộp thoại) tiêu điểm bị cướp về nút Quay lại.
  const latest = useRef({ onCancel, pending });
  useEffect(() => {
    latest.current = { onCancel, pending };
  });
  useEffect(() => {
    const first = document.activeElement;
    const hasField = Boolean(cancelRef.current?.closest('.dialog')?.querySelector('input, textarea, select'));
    if (!hasField) cancelRef.current?.focus();
    else (cancelRef.current?.closest('.dialog')?.querySelector('input, textarea, select') as HTMLElement | null)?.focus();
    const dialog = cancelRef.current?.closest<HTMLElement>('.dialog') ?? null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !latest.current.pending) latest.current.onCancel();
      trapTab(e, dialog);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (first instanceof HTMLElement) first.focus();
    };
  }, []);

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && !pending && onCancel()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <h2 id="dialog-title" className="text-h2" style={{ margin: 0 }}>{title}</h2>
        <div className="dialog__body">{children}</div>
        <div className="dialog__actions">
          <Button ref={cancelRef} kind="secondary" onClick={onCancel} disabled={pending}>{cancelLabel}</Button>
          <Button kind={kind} onClick={onConfirm} disabled={disabled} loading={pending} loadingLabel="Đang xử lý...">{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}
