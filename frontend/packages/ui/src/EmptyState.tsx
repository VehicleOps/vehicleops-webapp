import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
  /** Kết quả thành công: biểu tượng màu `good`. */
  tone?: 'good';
}

export function EmptyState({ icon: Icon, title, body, action, tone }: EmptyStateProps) {
  return (
    <div className={`empty-state${tone ? ` empty-state--${tone}` : ''}`}>
      {Icon ? <Icon className="empty-state__icon" size={40} aria-hidden="true" /> : null}
      <h2 className="text-h2" style={{ margin: 0 }}>{title}</h2>
      {body ? <p className="empty-state__body text-muted" style={{ margin: 0 }}>{body}</p> : null}
      {action}
    </div>
  );
}
