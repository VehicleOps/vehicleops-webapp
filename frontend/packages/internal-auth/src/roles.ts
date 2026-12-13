/**
 * Vai trò nội bộ và phân hệ tương ứng (CLAUDE.md Mục 2.1, 4.2).
 * Giá trị theo API; nhãn tiếng Việt chỉ để hiển thị.
 */
export type InternalRole = 'NVVH' | 'ROM' | 'GIAM_DOC' | 'IT_ADMIN';

export const INTERNAL_ROLES: readonly InternalRole[] = ['NVVH', 'ROM', 'GIAM_DOC', 'IT_ADMIN'];

export const ROLE_LABEL: Record<InternalRole, string> = {
  NVVH: 'Nhân viên vận hành',
  ROM: 'Quản lý vận hành',
  GIAM_DOC: 'Giám đốc',
  IT_ADMIN: 'Quản trị hệ thống',
};

/** Tên phân hệ hiện trên nút chọn phân hệ (NB-00c). */
export const APP_LABEL: Record<InternalRole, string> = {
  NVVH: 'Phân hệ Tác nghiệp',
  ROM: 'Phân hệ Quản trị',
  GIAM_DOC: 'Phân hệ Quản trị chính sách',
  IT_ADMIN: 'Phân hệ Quản trị hệ thống',
};

/** Trang đầu sau đăng nhập của từng phân hệ (Mục 4.2). */
export const HOME_PATH: Record<InternalRole, string> = {
  NVVH: '/ca',
  ROM: '/hop-thu',
  GIAM_DOC: '/tham-so',
  IT_ADMIN: '/tai-khoan',
};

/** Địa chỉ gốc của từng ứng dụng khi phát triển; bản triển khai ghi đè bằng `appUrls`. */
export const DEV_APP_URLS: Record<InternalRole, string> = {
  NVVH: 'http://localhost:5172',
  ROM: 'http://localhost:5173',
  GIAM_DOC: 'http://localhost:5174',
  IT_ADMIN: 'http://localhost:5175',
};

export function isInternalRole(value: string): value is InternalRole {
  return (INTERNAL_ROLES as readonly string[]).includes(value);
}

export interface InternalUser {
  id: string;
  role: string | null;
  roles: string[];
  aud: string;
  displayName: string;
  email: string | null;
  branchIds: string[];
  status: string;
  version: number;
}

/** Các vai trò nội bộ hợp lệ của tài khoản, theo thứ tự API trả. */
export function internalRolesOf(user: InternalUser): InternalRole[] {
  return user.roles.filter(isInternalRole);
}

/**
 * NB-00d: không cấp phiên khi chưa có vai trò nội bộ, hoặc NVVH và ROM chưa có chi nhánh (Mục 7.2, quy tắc).
 * Chỉ vai trò đủ điều kiện mới được tính là vào được.
 */
export function usableRolesOf(user: InternalUser): InternalRole[] {
  return internalRolesOf(user).filter((r) => (r === 'NVVH' || r === 'ROM' ? user.branchIds.length > 0 : true));
}
