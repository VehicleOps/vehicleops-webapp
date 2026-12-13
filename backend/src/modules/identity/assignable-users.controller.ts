import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { Roles, Scope } from '../../platform/access/decorators';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { Database } from '../../platform/database';
import { problems } from '../../platform/problem';

class AssignableUsersQuery {
  @ApiProperty({ enum: ['NVVH', 'ROM'] }) @IsIn(['NVVH', 'ROM']) role!: 'NVVH' | 'ROM';
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
}

class AssignableUser {
  @ApiProperty() id!: string;
  @ApiProperty() staffCode!: string;
  @ApiProperty() name!: string;
}

class AssignableUserList {
  @ApiProperty() role!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ type: [AssignableUser] }) items!: AssignableUser[];
}

// Chọn người thực hiện, quản lý đồng ý: chỉ trả mã, mã nhân viên, họ tên của người thuộc chi nhánh.
@ApiTags('assignments')
@ApiBearerAuth()
@Controller('assignable-users')
export class AssignableUsersController {
  constructor(private readonly db: Database) {}

  @Get() @Roles('NVVH', 'ROM') @ApiOkResponse({ type: AssignableUserList })
  async list(@Scope() scope: AccessScope, @Query() query: AssignableUsersQuery): Promise<AssignableUserList> {
    const branchId = query.branchId ?? scope.branchIds[0];
    if (!branchId || !canAccessBranch(scope, branchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');
    const rows = await this.db.client.account.findMany({
      where: {
        id: { not: scope.accountId }, status: 'ACTIVE',
        staff: { role_assignments: { some: { revoked_at: null, branch_id: branchId, role: { name: query.role === 'ROM' ? 'BRANCH_MANAGER' : 'NVVH' } } } },
      },
      select: { id: true, full_name: true, staff: { select: { staff_code: true } } },
      orderBy: { full_name: 'asc' },
    });
    return { role: query.role, branchId, items: rows.map((r) => ({ id: r.id, staffCode: r.staff!.staff_code, name: r.full_name })) };
  }
}
