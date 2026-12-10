import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Clock, Info, Sparkles, TriangleAlert } from 'lucide-react';

export type BannerTone = 'info' | 'warning' | 'attention' | 'good' | 'waiting' | 'ai';

const TONE_CLASS: Record<BannerTone, string> = {
  info: 'tone-active',
  warning: 'tone-warning',
  attention: 'tone-attention',
  good: 'tone-good',
  waiting: 'tone-waiting',
  ai: 'tone-ai',
};

const ICON = {
  info: Info,
  warning: TriangleAlert,
  attention: CircleAlert,
  good: CircleCheck,
  waiting: Clock,
  ai: Sparkles,
} as const;

export interface BannerProps {
  tone: BannerTone;
  children: ReactNode;
  /** Nút hoặc liên kết hành động, ví dụ "Tải lại", "Thử lại". */
  action?: ReactNode;
}

/** Banner luôn có biểu tượng để màu không phải kênh duy nhất truyền nghĩa (Mục 9.1). */
export function Banner({ tone, children, action }: BannerProps) {
  const Icon = ICON[tone];
  const role = tone === 'attention' || tone === 'warning' ? 'alert' : 'status';
  return (
    <div className={`banner ${TONE_CLASS[tone]}`} role={role}>
      <Icon size={20} aria-hidden="true" />
      <div className="banner__body">{children}</div>
      {action ? <div className="banner__action">{action}</div> : null}
    </div>
  );
}
