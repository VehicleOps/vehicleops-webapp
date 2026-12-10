import type { ReactNode } from 'react';
import { FileQuestion, ShieldX } from 'lucide-react';
import { EmptyState } from './EmptyState';

export interface StatusPageProps {
  /** Nút quay về do ứng dụng cung cấp để dùng đúng liên kết router: "Về trang chính" hoặc "Về trang chủ" với khách. */
  action: ReactNode;
}

/** Trang 403 (Mục 6.9). Ứng dụng đặt trang này trong khung điều hướng của phân hệ. */
export function ForbiddenPage({ action }: StatusPageProps) {
  return (
    <EmptyState
      icon={ShieldX}
      title="Bạn không có quyền xem trang này"
      body="Tài khoản của bạn không được cấp quyền với nội dung này. Nếu cần, hãy liên hệ người quản trị."
      action={action}
    />
  );
}

/** Trang 404 (Mục 6.9). */
export function NotFoundPage({ action }: StatusPageProps) {
  return (
    <EmptyState
      icon={FileQuestion}
      title="Không tìm thấy trang"
      body="Đường dẫn không đúng hoặc nội dung đã được chuyển đi. Hãy quay lại và thử lại."
      action={action}
    />
  );
}
