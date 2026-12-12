import { AbilityBuilder, createMongoAbility, type MongoAbility, subject } from '@casl/ability';
import type { ApiRole } from './roles';

// Phạm vi dữ liệu của một yêu cầu, dựng từ phiên (docs/backend/02 mục 5.4).
export interface AccessScope {
  accountId: string;
  audience: 'customer' | 'internal';
  activeRole: ApiRole;
  roles: ApiRole[];
  // NVVH, ROM: chi nhánh được gán hoặc phụ trách. Giám đốc, IT Admin: mọi chi nhánh (NFR-01, D-23).
  allBranches: boolean;
  branchIds: string[];
  customerId: string | null;
}

export const canAccessBranch = (scope: AccessScope, branchId: string): boolean =>
  scope.allBranches || scope.branchIds.includes(branchId);

// Điều kiện lọc cho truy vấn danh sách; undefined nghĩa là không giới hạn chi nhánh.
export const branchFilter = (scope: AccessScope): { in: string[] } | undefined =>
  scope.allBranches ? undefined : { in: scope.branchIds };

export type Action = 'read' | 'update';
export type SubjectName = 'Account';
export type AppAbility = MongoAbility;

// Bọc bản ghi để CASL biết loại đối tượng khi kiểm điều kiện.
export const asSubject = <T extends object>(name: SubjectName, record: T) => subject(name, record);

// Quy tắc trên bản ghi. Mỗi phase thêm quy tắc của thực thể mình; P1 chỉ có tài khoản của chính người dùng.
export function abilityFor(scope: AccessScope): AppAbility {
  const { can, build } = new AbilityBuilder(createMongoAbility);
  can(['read', 'update'], 'Account', { id: scope.accountId });
  return build();
}
