import type { ReactNode } from 'react';

/** Thẻ biểu mẫu căn giữa, rộng khoảng 440 px trên máy tính (KH-01, KH-02, KH-20). */
export function FormCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="form-card">
      <h1 className="text-h1" style={{ margin: 0 }}>{title}</h1>
      {children}
    </section>
  );
}

export interface BottomActionBarProps {
  children: ReactNode;
  /** Dòng ghi chú phía trên nút chính. */
  note?: string;
  /** Trên điện thoại đặt hai nút ngang hàng để thanh đáy không che nội dung. */
  inline?: boolean;
}

/**
 * Nút chính của màn: trên điện thoại cố định ở đáy, cao 56; trên máy tính là nhóm nút
 * ở góc dưới bên phải của khối nội dung, nút chính ngoài cùng bên phải (CLAUDE.md Mục 7.0).
 */
export function BottomActionBar({ children, note, inline = false }: BottomActionBarProps) {
  return (
    <div className={`action-bar${inline ? ' action-bar--inline' : ''}`}>
      {note ? <p className="action-bar__note text-small text-muted">{note}</p> : null}
      <div className="action-bar__buttons">{children}</div>
    </div>
  );
}
