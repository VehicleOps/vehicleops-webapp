import { unitLabel } from '@vehicleops/domain';
import { SkeletonList } from '@vehicleops/ui';
import { usePolicyParameters } from './queries';

/** Mốc hủy, mức mất cọc và phí trả trễ, đọc từ tham số chính sách (không viết cứng). */
export function PolicyTerms() {
  const policy = usePolicyParameters();
  const p = policy.data;
  if (!p) {
    return policy.isError ? <p className="text-muted" style={{ margin: 0 }}>Chưa tải được chính sách. Thử tải lại trang.</p> : <SkeletonList rows={2} />;
  }
  const fmt = (key: string) => (p[key] ? `${p[key]?.value} ${unitLabel(p[key]?.unit ?? '')}` : null);
  return (
    <ul className="plain-list">
      {fmt('H') ? <li>Hủy trước giờ nhận xe {fmt('H')} được hoàn toàn bộ tiền cọc.</li> : null}
      {p.FORFEIT_RATE ? <li>Hủy muộn hơn mức trên hoặc không đến nhận: mất {p.FORFEIT_RATE.value}% tiền cọc giữ chỗ.</li> : null}
      {fmt('G') ? <li>Trả xe trễ trong {fmt('G')} không tính phí.</li> : null}
      {fmt('M') ? <li>Trả xe trễ quá {fmt('M')} tính thêm một ngày thuê.</li> : null}
    </ul>
  );
}
