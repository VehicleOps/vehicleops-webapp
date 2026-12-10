export interface SkeletonListProps {
  rows?: number;
}

/** Khung xương dạng danh sách cho trạng thái đang tải. */
export function SkeletonList({ rows = 5 }: SkeletonListProps) {
  return (
    <div className="skeleton-list" role="status" aria-label="Đang tải">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row" />
      ))}
    </div>
  );
}
