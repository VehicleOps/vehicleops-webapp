import type { ApiRole } from '../../platform/access/roles';
import type { Principal } from './principal';

export function toMeView(
  account: { id: string; email: string | null; phone: string; full_name: string; version: number; status: string },
  principal: Principal,
  activeRole: ApiRole | null,
  branchIds: string[],
) {
  return {
    id: account.id,
    role: activeRole,
    roles: principal.roles as string[],
    requiresRoleSelection: principal.roles.length > 1,
    aud: principal.audience,
    displayName: account.full_name,
    email: account.email,
    phone: account.phone as string | null,
    branchIds,
    status: account.status,
    version: account.version,
  };
}
