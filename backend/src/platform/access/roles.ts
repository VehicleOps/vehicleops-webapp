// Mã vai trò trên API và tên vai trò trong CSDL theo ERD; ánh xạ ở đúng một chỗ này (ERD-20).
export type ApiRole = 'CUSTOMER' | 'NVVH' | 'ROM' | 'GIAM_DOC' | 'IT_ADMIN';
export type InternalApiRole = Exclude<ApiRole, 'CUSTOMER'>;

const DB_TO_API: Record<string, InternalApiRole> = {
  DIRECTOR: 'GIAM_DOC',
  BRANCH_MANAGER: 'ROM',
  IT_ADMIN: 'IT_ADMIN',
  NVVH: 'NVVH',
};

export const dbRoleName = (role: ApiRole): string =>
  role === 'CUSTOMER' ? 'CUSTOMER' : (Object.entries(DB_TO_API).find(([, api]) => api === role)?.[0] ?? role);

export const apiRoleOf = (dbName: string): InternalApiRole | undefined => DB_TO_API[dbName];

const PRIORITY: InternalApiRole[] = ['GIAM_DOC', 'ROM', 'NVVH', 'IT_ADMIN'];

// BR-S38: chỉ ROM với NVVH, hoặc Giám đốc với ROM được kiêm nhiệm; IT Admin không kiêm gì.
export function isValidRoleSet(roles: InternalApiRole[]): boolean {
  const set = new Set(roles);
  if (set.size === 1) return true;
  if (set.size !== 2) return false;
  return (set.has('ROM') && set.has('NVVH')) || (set.has('GIAM_DOC') && set.has('ROM'));
}

export const sortByPriority = (roles: InternalApiRole[]): InternalApiRole[] =>
  [...new Set(roles)].sort((a, b) => PRIORITY.indexOf(a) - PRIORITY.indexOf(b));
