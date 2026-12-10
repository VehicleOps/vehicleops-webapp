import { Building2, Cable, ScrollText, Users } from 'lucide-react';
import { AdminShell } from '@vehicleops/internal-auth';

const ITEMS = [
  { to: '/tai-khoan', label: 'Tài khoản', icon: Users },
  { to: '/chi-nhanh', label: 'Chi nhánh', icon: Building2 },
  { to: '/dich-vu/vnpay', label: 'Dịch vụ bên ngoài', icon: Cable, alsoActive: ['/dich-vu/email', '/dich-vu/llm'] },
  { to: '/nhat-ky', label: 'Nhật ký', icon: ScrollText },
] as const;

/** Khung Quản trị hệ thống: thanh bên bốn mục (CLAUDE.md Mục 5.5). */
export function SystemShell() {
  return <AdminShell title="Quản trị hệ thống" roleLabel="Quản trị hệ thống" items={ITEMS} scopeNote="Phạm vi: toàn hệ thống; không duyệt quyết định nghiệp vụ, không thay đổi chính sách" />;
}
