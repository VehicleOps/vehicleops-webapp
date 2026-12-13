import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { Equals, IsBoolean, IsDefined, IsInt, IsOptional, IsUUID, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export const CONDITIONS = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'] as const;

export class ReadinessChecks {
  @ApiProperty() @IsBoolean() C1!: boolean;
  @ApiProperty() @IsBoolean() C2!: boolean;
  @ApiProperty() @IsBoolean() C3!: boolean;
  @ApiProperty() @IsBoolean() C4!: boolean;
  @ApiProperty() @IsBoolean() C5!: boolean;
  @ApiProperty() @IsBoolean() C6!: boolean;
}

export class ConfirmReadinessDto {
  @ApiProperty() @Equals(true) confirmed!: boolean;
  @ApiProperty({ description: 'Mức nhiên liệu hoặc pin đo lúc kiểm tra (D-44)' }) @IsInt() @Min(0) @Max(100) energyLevel!: number;
  @ApiProperty({ type: ReadinessChecks }) @IsDefined() @ValidateNested() @Type(() => ReadinessChecks) checks!: ReadinessChecks;
}

export class MaintenanceReasonDto {
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(500) reason!: string;
}

export class OutOfServiceDto extends MaintenanceReasonDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() incidentId?: string;
}

export class ReadinessDetail {
  @ApiProperty() energyMin!: number;
  @ApiProperty({ type: [String] }) openIncidentIds!: string[];
  @ApiProperty() maintenanceDue!: boolean;
  @ApiProperty({ type: [String] }) flaggedMaintenanceIds!: string[];
}

export class ReadinessPreview {
  @ApiProperty() vehicleId!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ nullable: true, type: Boolean, description: 'Trống: chờ nhân viên đo (D-44)' }) C2!: boolean | null;
  @ApiProperty() C4!: boolean;
  @ApiProperty() C5!: boolean;
  @ApiProperty() C6!: boolean;
  @ApiProperty({ type: ReadinessDetail }) detail!: ReadinessDetail;
}

export class VehicleRef {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() etag!: string;
}

export class ReadinessResult {
  @ApiProperty({ enum: ['PASSED', 'FAILED_DOCUMENTS', 'FAILED_MAINTENANCE'] }) result!: string;
  @ApiProperty({ type: ReadinessChecks }) checks!: ReadinessChecks;
  @ApiProperty({ type: [String] }) failed!: string[];
  @ApiProperty({ type: VehicleRef }) vehicle!: VehicleRef;
  @ApiPropertyOptional() maintenanceOrderId?: string;
}
