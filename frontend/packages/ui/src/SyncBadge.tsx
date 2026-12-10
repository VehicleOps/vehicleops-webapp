import { Cloud, CloudOff, RefreshCw } from 'lucide-react';

export interface SyncBadgeProps {
  /** `offline` thắng `pending`: mất mạng thì luôn hiện "Ngoại tuyến". */
  online: boolean;
  /** Số bản ghi chờ đồng bộ. */
  pending: number;
}

/** Huy hiệu đồng bộ của Tác nghiệp: Đã đồng bộ (good), Chờ đồng bộ n (warning), Ngoại tuyến (neutral). */
export function SyncBadge({ online, pending }: SyncBadgeProps) {
  if (!online) return <span className="badge tone-neutral sync-badge" role="status"><CloudOff size={14} aria-hidden="true" />Ngoại tuyến</span>;
  if (pending > 0) return <span className="badge tone-warning sync-badge" role="status"><RefreshCw size={14} aria-hidden="true" />Chờ đồng bộ {pending}</span>;
  return <span className="badge tone-good sync-badge" role="status"><Cloud size={14} aria-hidden="true" />Đã đồng bộ</span>;
}
