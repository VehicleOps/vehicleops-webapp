import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Roles, Scope } from './access/decorators';
import type { AccessScope } from './access/scope';
import { Database } from './database';
import { PageQuery, pageWindow } from './pagination';
import { problems } from './problem';
import { isVnDate, startOfNextVnDay, startOfVnDay } from './vn-date';

class AuditEventDto {
  @ApiProperty() at!: string;
  @ApiProperty() entityType!: string;
  @ApiProperty() entityId!: string;
  @ApiProperty() transition!: string;
  @ApiProperty({ nullable: true, type: String }) from!: string | null;
  @ApiProperty({ nullable: true, type: String }) to!: string | null;
  @ApiProperty({ nullable: true, type: String }) actor!: string | null;
  @ApiProperty({ nullable: true, type: String }) actorName!: string | null;
  @ApiProperty({ nullable: true, type: String }) actorRole!: string | null;
}

class AuditPage {
  @ApiProperty({ type: [AuditEventDto] }) items!: AuditEventDto[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}

class AuditQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsUUID() actorId?: string;
  @ApiPropertyOptional({ description: 'Nhiều giá trị, phân tách bằng dấu phẩy' }) @IsOptional() @IsString() @MaxLength(200) entityType?: string;
  @ApiPropertyOptional({ description: 'YYYY-MM-DD theo giờ Việt Nam' }) @IsOptional() @IsString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() to?: string;
}

// Giám đốc chỉ xem thay đổi tham số, văn bản điều khoản (docs/backend/04, C-55); ROM chỉ xem sự kiện của chi nhánh mình.
const DIRECTOR_ENTITIES = ['PolicyParameter', 'PolicyVersion'];

@ApiExtraModels(AuditEventDto, AuditPage)
@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit-events')
export class AuditController {
  constructor(private readonly db: Database) {}

  // Có page hoặc pageSize thì trả { items, meta }; không có thì trả mảng (màn lịch sử chính sách GD-04).
  @Get() @Roles('IT_ADMIN', 'GIAM_DOC', 'ROM') @ApiOkResponse({ description: 'Mảng khi không có page, pageSize; { items, meta } khi có', schema: { oneOf: [
    { type: 'array', items: { $ref: getSchemaPath(AuditEventDto) } },
    { $ref: getSchemaPath(AuditPage) },
  ] } })
  async list(@Scope() scope: AccessScope, @Query() query: AuditQuery) {
    const errors = [];
    for (const field of ['from', 'to'] as const) {
      const v = query[field];
      if (v !== undefined && !isVnDate(v)) errors.push({ field, code: 'INVALID_DATE' });
    }
    if (errors.length > 0) throw problems.validation(errors);

    const asked = (query.entityType ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const types = scope.activeRole === 'GIAM_DOC' ? (asked.length ? asked.filter((t) => DIRECTOR_ENTITIES.includes(t)) : DIRECTOR_ENTITIES) : asked;
    const where = {
      ...(types.length > 0 && { entity_type: { in: types } }),
      ...(scope.activeRole === 'GIAM_DOC' && types.length === 0 && { entity_type: { in: [] as string[] } }),
      ...(scope.activeRole === 'ROM' && { branch_id: { in: scope.branchIds } }),
      ...(query.actorId && { actor_account_id: query.actorId }),
      ...((query.from || query.to) && { occurred_at: { ...(query.from && { gte: startOfVnDay(query.from) }), ...(query.to && { lt: startOfNextVnDay(query.to) }) } }),
    };
    const paged = query.page !== undefined || query.pageSize !== undefined;
    const { page, pageSize, skip, take } = pageWindow(query);
    const [total, rows] = await Promise.all([
      paged ? this.db.client.auditEvent.count({ where }) : Promise.resolve(0),
      this.db.client.auditEvent.findMany({ where, include: { actor: { select: { full_name: true } } }, orderBy: { occurred_at: 'desc' }, skip: paged ? skip : 0, take: paged ? take : 500 }),
    ]);
    const items = rows.map((r) => ({
      at: r.occurred_at.toISOString(),
      // Tham số chính sách dùng khóa tham số làm mã đối tượng để màn lịch sử đọc được.
      entityType: r.entity_type, entityId: (r.entity_type === 'PolicyParameter' && (r.payload as { param_key?: string } | null)?.param_key) || r.entity_id || '',
      transition: r.action, from: r.from_state, to: r.to_state, actor: r.actor_account_id, actorName: r.actor?.full_name ?? null, actorRole: r.actor_role,
    }));
    return paged ? { items, meta: { total, page, pageSize } } : items;
  }
}
