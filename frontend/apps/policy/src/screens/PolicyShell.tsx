import { BarChart3, ScrollText } from 'lucide-react';
import { AdminShell } from '@vehicleops/internal-auth';

const ITEMS = [
  { to: '/tham-so', label: 'Chính sách, tham số', icon: ScrollText, alsoActive: ['/tham-so-ai', '/dieu-khoan', '/lich-su'] },
  { to: '/bao-cao', label: 'Báo cáo', icon: BarChart3 },
] as const;

/** Khung Quản trị chính sách: thanh bên hai mục (CLAUDE.md Mục 5.4). */
export function PolicyShell() {
  return <AdminShell title="Quản trị chính sách" roleLabel="Giám đốc" items={ITEMS} scopeNote="Phạm vi: toàn bộ chi nhánh; người duy nhất được thay đổi chính sách" />;
}
