import { type InternalApiRole, isValidRoleSet } from '../../platform/access/roles';
import type { ProblemDetail } from '../../platform/problem';

export const INTERNAL_ROLES: readonly InternalApiRole[] = ['NVVH', 'ROM', 'GIAM_DOC', 'IT_ADMIN'];
// Vai trò cấp chi nhánh (RoleScope.BRANCH); GIAM_DOC và IT_ADMIN là cấp hệ thống, không gắn chi nhánh.
export const isBranchRole = (r: InternalApiRole): boolean => r === 'NVVH' || r === 'ROM';

export interface RoleRuleResult {
  invalid: ProblemDetail[];
  guard: ProblemDetail[];
}

// BR-S38 và quy tắc phạm vi: 400 cho dữ liệu sai, 422 cho tổ hợp vai trò không được phép (vai trò cũ giữ nguyên).
export function roleRuleErrors(roles: string[], branchIds: string[]): RoleRuleResult {
  const invalid: ProblemDetail[] = [];
  const guard: ProblemDetail[] = [];
  const unique = [...new Set(roles)];
  if (unique.length === 0) invalid.push({ field: 'roles', code: 'REQUIRED' });
  else if (unique.some((r) => !INTERNAL_ROLES.includes(r as InternalApiRole))) invalid.push({ field: 'roles', code: 'INVALID_VALUE' });
  else {
    const set = unique as InternalApiRole[];
    if (!isValidRoleSet(set)) {
      guard.push({ code: set.includes('IT_ADMIN') ? 'IT_ADMIN_CANNOT_COMBINE' : 'ROLE_COMBINATION_NOT_ALLOWED', target: 'roles' });
    }
    const hasBranchRole = set.some(isBranchRole);
    if (hasBranchRole && branchIds.length === 0) invalid.push({ field: 'branchIds', code: 'REQUIRED' });
    if (!hasBranchRole && branchIds.length > 0) invalid.push({ field: 'branchIds', code: 'NOT_ALLOWED_FOR_ROLE' });
  }
  return { invalid, guard };
}
