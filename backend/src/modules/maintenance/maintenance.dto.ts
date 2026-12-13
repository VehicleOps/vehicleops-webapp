import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../../platform/pagination';

export const MAX_GARAGE_PHOTOS = 6;

export class ListMaintenanceQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'Một hoặc nhiều trạng thái, cách nhau bằng dấu phẩy' }) @IsOptional() @IsString() status?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() vehicleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() assigneeId?: string;
}

export class CreateMaintenanceDto {
  @ApiProperty() @IsUUID() vehicleId!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(1000) reason!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() incidentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() assigneeId?: string;
  @ApiPropertyOptional({ description: 'Ngày hẹn theo giờ Việt Nam; lịch giữ tính từ 00:00 ngày đó' }) @IsOptional() @IsISO8601({ strict: true }) scheduledStartAt?: string;
}

export class AssignMaintenanceDto {
  @ApiProperty() @IsUUID() assigneeId!: string;
}

export class SendToGarageDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(150) garageName!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(150) garageContact?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(MAX_GARAGE_PHOTOS) @IsUUID(undefined, { each: true }) handoverPhotoFileIds?: string[];
  @ApiPropertyOptional() @IsOptional() @IsUUID() romApprovedBy?: string;
}

export class CompleteMaintenanceDto {
  @ApiProperty() @IsString() @MaxLength(2000) result!: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000) actualCost?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(2_000_000_000) odo?: number;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayNotEmpty() @ArrayMaxSize(MAX_GARAGE_PHOTOS) @IsUUID(undefined, { each: true }) receiptPhotoFileIds?: string[];
}

export class CancelMaintenanceDto {
  @ApiProperty() @IsString() @MaxLength(500) reason!: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() retire?: boolean;
}

export class DecideMaintenanceDto {
  @ApiProperty({ enum: ['CONTINUE', 'RETIRE'] }) @IsIn(['CONTINUE', 'RETIRE']) decision!: 'CONTINUE' | 'RETIRE';
  @ApiProperty() @IsString() @MaxLength(500) reason!: string;
}

export class MaintenanceRomDecision {
  @ApiProperty() decision!: string;
  @ApiProperty() reason!: string;
  @ApiProperty() byName!: string;
  @ApiProperty() at!: string;
}

export class MaintenanceView {
  @ApiProperty() id!: string;
  @ApiProperty() vehicleId!: string;
  @ApiProperty() vehiclePlate!: string;
  @ApiProperty() modelName!: string;
  @ApiProperty() vehicleStatus!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ enum: ['INCIDENT', 'READINESS_CHECK', 'MANUAL'] }) source!: string;
  @ApiProperty({ type: String, nullable: true }) incidentId!: string | null;
  @ApiProperty() status!: string;
  @ApiProperty() version!: number;
  @ApiProperty() createdBy!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: String, nullable: true }) assigneeId!: string | null;
  @ApiProperty({ type: String, nullable: true }) assigneeName!: string | null;
  @ApiPropertyOptional() garageName?: string;
  @ApiPropertyOptional() garageContact?: string;
  @ApiPropertyOptional() result?: string;
  @ApiPropertyOptional() actualCost?: number;
  @ApiPropertyOptional() odo?: number;
  @ApiPropertyOptional() completedAt?: string;
  @ApiProperty() consecutive!: number;
  @ApiProperty() needsRomAttention!: boolean;
  @ApiPropertyOptional() scheduledStartAt?: string;
  @ApiPropertyOptional() scheduledEndAt?: string;
  @ApiPropertyOptional() cancelReason?: string;
  @ApiPropertyOptional({ type: MaintenanceRomDecision }) romDecision?: MaintenanceRomDecision;
  @ApiProperty({ type: [String] }) allowedActions!: string[];
}

export class MaintenanceDecisionVehicle {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
}

export class MaintenanceDecisionResult {
  @ApiProperty({ type: MaintenanceView }) maintenanceOrder!: MaintenanceView;
  @ApiProperty({ type: MaintenanceDecisionVehicle }) vehicle!: MaintenanceDecisionVehicle;
}

export class MaintenancePage {
  @ApiProperty({ type: [MaintenanceView] }) items!: MaintenanceView[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}
