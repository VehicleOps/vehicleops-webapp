/** Vai trò có tài khoản (CLAUDE.md Mục 2.1). Giá trị khớp `role` mà demo-api trả. */
export type Role = 'CUSTOMER' | 'NVVH' | 'ROM' | 'GIAM_DOC' | 'IT_ADMIN';

export const ROLE_LABEL: Record<Role, string> = {
  CUSTOMER: 'Khách hàng',
  NVVH: 'Nhân viên vận hành',
  ROM: 'Quản lý vận hành',
  GIAM_DOC: 'Giám đốc',
  IT_ADMIN: 'Quản trị hệ thống',
};
