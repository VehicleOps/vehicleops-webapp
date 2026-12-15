import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PageQuery } from '../../platform/pagination';

export const DISCREPANCY_TYPES = ['CASH', 'KEYS', 'VEHICLE', 'OTHER'] as const;
const MAX_CASH = 2_000_000_000;

export class CreateHandoverDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateHandoverDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(MAX_CASH) cashInDrawer?: number;
}

export class DiscrepancyDto {
  @ApiProperty({ enum: DISCREPANCY_TYPES }) @IsIn(DISCREPANCY_TYPES) type!: (typeof DISCREPANCY_TYPES)[number];
  @ApiProperty() @IsString() @MaxLength(1000) description!: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(MAX_CASH) countedValue?: number;
}

export class ReportDiscrepanciesDto {
  @ApiProperty({ type: [DiscrepancyDto] }) @IsArray() @ArrayNotEmpty() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => DiscrepancyDto) items!: DiscrepancyDto[];
}

export class ResolveHandoverDto {
  @ApiProperty() @IsString() @MaxLength(2000) resolution!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() responsiblePersonId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() assigneeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() selfAcknowledge?: boolean;
}

export class ListHandoversQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ description: 'Một hoặc nhiều trạng thái, cách nhau bằng dấu phẩy' }) @IsOptional() @IsString() status?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) date?: string;
  @ApiPropertyOptional({ enum: ['current'] }) @IsOptional() @IsIn(['current']) scope?: 'current';
}

export class HandoverVehicle {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
}

export class HandoverSummary {
  @ApiProperty() cashCollected!: number;
  @ApiPropertyOptional({ description: 'Số dư gồm tiền đầu ca và thu trừ chi' }) cashBalance?: number;
  @ApiProperty({ type: [String] }) openOrders!: string[];
  @ApiProperty({ type: [String] }) pendingPickups!: string[];
  @ApiProperty({ type: [HandoverVehicle] }) vehiclesAtBranch!: HandoverVehicle[];
  @ApiProperty({ type: [String] }) openIncidents!: string[];
}

export class HandoverShift {
  @ApiProperty() id!: string;
  @ApiProperty() date!: string;
  @ApiProperty() startTime!: string;
  @ApiProperty() endTime!: string;
}

export class HandoverComparison {
  @ApiProperty() type!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: Number, nullable: true }) declaredValue!: number | null;
  @ApiProperty({ type: Number, nullable: true }) countedValue!: number | null;
  @ApiProperty({ type: Number, nullable: true }) difference!: number | null;
  @ApiProperty({ type: [String] }) photoFileIds!: string[];
}

export class HandoverView {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() branchName!: string;
  @ApiProperty() submittedBy!: string;
  @ApiProperty() submittedByName!: string;
  @ApiProperty() status!: string;
  @ApiProperty() version!: number;
  @ApiProperty() notes!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: String, nullable: true }) submittedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) deadlineAt!: string | null;
  @ApiProperty({ type: HandoverShift }) shift!: HandoverShift;
  @ApiProperty({ type: HandoverSummary }) summary!: HandoverSummary;
  @ApiPropertyOptional() cashInDrawer?: number;
  @ApiProperty({ type: [DiscrepancyDto] }) discrepancies!: DiscrepancyDto[];
  @ApiProperty({ type: [HandoverComparison] }) comparison!: HandoverComparison[];
  @ApiPropertyOptional() ackBy?: string;
  @ApiPropertyOptional() ackByName?: string;
  @ApiPropertyOptional() assigneeName?: string;
  @ApiPropertyOptional() receiverName?: string;
  @ApiPropertyOptional() reportedByName?: string;
  @ApiPropertyOptional() resolvedByName?: string;
  @ApiPropertyOptional() responsiblePersonName?: string;
  @ApiPropertyOptional() resolution?: string;
  @ApiProperty({ type: [String] }) allowedActions!: string[];
}

export class HandoverPage {
  @ApiProperty({ type: [HandoverView] }) items!: HandoverView[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}
