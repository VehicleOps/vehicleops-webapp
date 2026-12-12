import { Injectable } from '@nestjs/common';
import { Database } from '../../platform/database';
import { type ApiRole, apiRoleOf, type InternalApiRole, isValidRoleSet, sortByPriority } from '../../platform/access/roles';

export interface Principal {
  accountId: string;
  status: string;
  audience: 'customer' | 'internal';
  roles: ApiRole[];
  // Chi nhánh theo từng vai trò (vai trò cấp hệ thống không có chi nhánh).
  roleBranches: Partial<Record<InternalApiRole, string[]>>;
}

@Injectable()
export class PrincipalService {
  constructor(private readonly db: Database) {}

  async load(accountId: string): Promise<Principal | null> {
    const account = await this.db.client.account.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        status: true,
        customer: { select: { account_id: true } },
        staff: {
          select: {
            role_assignments: {
              where: { revoked_at: null },
              select: { branch_id: true, role: { select: { name: true } } },
            },
          },
        },
      },
    });
    if (!account) return null;
    if (account.customer) {
      return { accountId, status: account.status, audience: 'customer', roles: ['CUSTOMER'], roleBranches: {} };
    }

    const roleBranches: Partial<Record<InternalApiRole, string[]>> = {};
    for (const a of account.staff?.role_assignments ?? []) {
      const role = apiRoleOf(a.role.name);
      if (!role) continue;
      (roleBranches[role] ??= []);
      if (a.branch_id) roleBranches[role].push(a.branch_id);
    }
    const found = Object.keys(roleBranches) as InternalApiRole[];
    // Tổ hợp vai trò sai BR-S38 thì không có vai trò dùng được (từ chối an toàn); NVVH, ROM phải có chi nhánh.
    const roles = isValidRoleSet(found) ? sortByPriority(found) : [];
    const usable = roles.filter((r) => (r === 'NVVH' || r === 'ROM' ? (roleBranches[r]?.length ?? 0) > 0 : true));
    return { accountId, status: account.status, audience: 'internal', roles: usable, roleBranches };
  }
}
