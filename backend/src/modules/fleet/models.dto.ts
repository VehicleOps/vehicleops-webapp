import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

export const VEHICLE_TYPES = ['MOPED', 'MOTORCYCLE', 'CAR'] as const;
export const ENERGY_SOURCES = ['GASOLINE', 'ELECTRIC'] as const;

export class VehicleModelView {
  @ApiProperty() id!: string;
  @ApiProperty() brand!: string;
  @ApiProperty() modelName!: string;
  @ApiProperty() modelYear!: number;
  @ApiProperty({ enum: VEHICLE_TYPES }) vehicleType!: string;
  @ApiProperty({ enum: ENERGY_SOURCES }) energySource!: string;
  @ApiProperty() seatingCapacity!: number;
  @ApiProperty({ nullable: true, type: Number }) engineCc!: number | null;
  @ApiProperty({ nullable: true, type: Number }) motorPowerKw!: number | null;
  @ApiProperty({ enum: ['NONE', 'A1', 'A', 'B'], description: 'Dẫn xuất từ loại xe, công suất, số chỗ (BR-L02, L03, L05)' }) requiredLicenseClass!: string;
  @ApiProperty({ nullable: true, type: Number, description: 'Giá đang hiệu lực, đọc từ bảng giá' }) dailyRate!: number | null;
  @ApiProperty({ nullable: true, type: Number }) hourlyRate!: number | null;
  @ApiProperty({ nullable: true, type: Number }) depositAmount!: number | null;
  @ApiProperty() version!: number;
  @ApiProperty() etag!: string;
}

export class VehicleModelList {
  @ApiProperty({ type: [VehicleModelView] }) items!: VehicleModelView[];
  @ApiProperty() meta!: { total: number };
}

export class ListModelsQuery {
  @ApiPropertyOptional({ enum: VEHICLE_TYPES }) @IsOptional() @IsIn(VEHICLE_TYPES) vehicleType?: string;
  @ApiPropertyOptional({ enum: ENERGY_SOURCES }) @IsOptional() @IsIn(ENERGY_SOURCES) energySource?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
}

class ModelFields {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) brand!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(120) modelName!: string;
  @ApiProperty() @IsInt() @Min(1990) @Max(2100) modelYear!: number;
  @ApiProperty({ enum: VEHICLE_TYPES }) @IsIn(VEHICLE_TYPES) vehicleType!: 'MOPED' | 'MOTORCYCLE' | 'CAR';
  @ApiProperty({ enum: ENERGY_SOURCES }) @IsIn(ENERGY_SOURCES) energySource!: 'GASOLINE' | 'ELECTRIC';
  @ApiProperty() @IsInt() @Min(1) @Max(60) seatingCapacity!: number;
  @ApiPropertyOptional({ description: 'Bắt buộc với xe xăng, không có với xe điện' }) @IsOptional() @IsInt() @Min(1) engineCc?: number;
  @ApiPropertyOptional({ description: 'Bắt buộc với xe điện, không có với xe xăng' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0.01) motorPowerKw?: number;
}

export class CreateModelDto extends ModelFields {
  @ApiPropertyOptional({ description: 'Cùng với hourlyRate, depositAmount: đặt giá đầu tiên có hiệu lực ngay' }) @IsOptional() @IsInt() @Min(1) dailyRate?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) hourlyRate?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) depositAmount?: number;
}

export class UpdateModelDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(80) brand?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(120) modelName?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1990) @Max(2100) modelYear?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(60) seatingCapacity?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) engineCc?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0.01) motorPowerKw?: number;
}
