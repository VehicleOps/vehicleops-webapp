import type { Tone } from '@vehicleops/domain';

export interface StatusBadgeProps {
  tone: Tone;
  label: string;
  /** Chữ đậm, dùng cho mức "Rất cao" và "Khẩn nhất" (Mục 9.6). */
  strong?: boolean;
}

/** Badge luôn có chữ: màu không phải kênh duy nhất truyền nghĩa (Mục 9.1). */
export function StatusBadge({ tone, label, strong = false }: StatusBadgeProps) {
  return <span className={`badge tone-${tone}${strong ? ' badge--strong' : ''}`}>{label}</span>;
}
