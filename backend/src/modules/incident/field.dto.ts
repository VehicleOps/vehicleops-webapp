import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsISO8601, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../../platform/pagination';

export const TARGET_TYPES = ['INCIDENT', 'SHIFT_HANDOVER'] as const;
const MAX_FINE = 2_000_000_000;

export class CreateAssignmentDto {
  @ApiProperty({ enum: TARGET_TYPES }) @IsIn(TARGET_TYPES) targetType!: (typeof TARGET_TYPES)[number];
  @ApiProperty() @IsUUID() targetId!: string;
  @ApiProperty() @IsUUID() staffId!: string;
}

export class CompleteAssignmentDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class ListAssignmentsQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() assigneeId?: string;
}

export class AssignmentView {
  @ApiProperty({ description: 'targetType:targetId:staffId' }) id!: string;
  @ApiProperty({ enum: TARGET_TYPES }) targetType!: string;
  @ApiProperty() targetId!: string;
  @ApiProperty() staffId!: string;
  @ApiProperty() staffName!: string;
  @ApiProperty({ enum: ['ASSIGNED', 'DONE'] }) status!: string;
  @ApiProperty() assignedAt!: string;
}

export class AssignmentPage {
  @ApiProperty({ type: [AssignmentView] }) items!: AssignmentView[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}

export class ReconcileViolationDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(15) plate!: string;
  @ApiProperty() @IsISO8601({ strict: true }) violatedAt!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(255) location!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(50) violationCode!: string;
  @ApiProperty({ description: 'Hạn xử lý ghi trên thông báo phạt' }) @IsISO8601({ strict: true }) dueAt!: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(MAX_FINE) amount?: number;
}

export class ConfirmViolationDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(MAX_FINE) amount?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notice?: string;
}

export class ViolationCustomer {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
}

export class ReconciliationView {
  @ApiProperty({ type: String, nullable: true }) id!: string | null;
  @ApiProperty({ enum: ['MATCHED', 'OUTSIDE_RENTAL', 'PLATE_NOT_FOUND'] }) result!: string;
  @ApiProperty({ type: Number, nullable: true }) amount!: number | null;
  @ApiProperty({ type: String, nullable: true }) rentalOrderId!: string | null;
  @ApiProperty({ type: ViolationCustomer, nullable: true }) customer!: ViolationCustomer | null;
  @ApiProperty({ type: String, nullable: true }) draftNotice!: string | null;
}

export class ConfirmedViolationView {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() incidentId!: string;
  @ApiProperty() suggestedDeductionAmount!: number;
}
