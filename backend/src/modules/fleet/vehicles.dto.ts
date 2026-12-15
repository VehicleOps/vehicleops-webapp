import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength, Max } from 'class-validator';
import { PageQuery } from '../../platform/pagination';

export const DOCUMENT_TYPES = ['REGISTRATION', 'TECHNICAL_INSPECTION', 'LIABILITY_INSURANCE'] as const;
export const EXPIRING_TYPES: readonly string[] = ['TECHNICAL_INSPECTION', 'LIABILITY_INSURANCE'];
const PLATE = /^[0-9A-Za-z][0-9A-Za-z .-]{4,13}$/;
const VIN = /^[A-HJ-NPR-Za-hj-npr-z0-9]{17}$/;

export class VehicleDocumentView {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: DOCUMENT_TYPES }) docType!: string;
  @ApiProperty() docNumber!: string;
  @ApiProperty({ nullable: true, type: String }) issuedAt!: string | null;
  @ApiProperty({ nullable: true, type: String }) validUntil!: string | null;
}

export class VehicleView {
  @ApiProperty() id!: string;
  @ApiProperty() plate!: string;
  @ApiProperty() vin!: string;
  @ApiProperty({ nullable: true, type: String }) color!: string | null;
  @ApiProperty() modelId!: string;
  @ApiProperty() modelName!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ description: 'Trạng thái FSM; giao diện hiển thị nhãn tiếng Việt' }) status!: string;
  @ApiProperty() unrecoverable!: boolean;
  @ApiProperty() maintenanceDue!: boolean;
  @ApiProperty() odo!: number;
  @ApiProperty() commissionedAt!: string;
  @ApiProperty({ nullable: true, type: String }) retiredAt!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Ngày hết hạn sớm nhất của các giấy tờ có thời hạn' }) docsExpireAt!: string | null;
  @ApiProperty({ type: [VehicleDocumentView] }) documents!: VehicleDocumentView[];
  @ApiProperty({ type: [String], description: 'Lệnh người gọi được thực hiện ở trạng thái hiện tại: activate, restore, recover, retire, out-of-service' }) allowedActions!: string[];
  @ApiProperty() version!: number;
  @ApiProperty() etag!: string;
}

export class ScheduleQuery {
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty({ format: 'date-time' }) @IsString() from!: string;
  @ApiProperty({ format: 'date-time' }) @IsString() to!: string;
}

class ScheduleVehicle {
  @ApiProperty() id!: string;
  @ApiProperty() plate!: string;
  @ApiProperty() modelName!: string;
  @ApiProperty() status!: string;
}

class ScheduleBlock {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty() status!: string;
}

class ScheduleBooking extends ScheduleBlock {
  @ApiProperty() orderId!: string;
  @ApiProperty() returnAt!: string;
}

class ScheduleMaintenance extends ScheduleBlock {
  @ApiProperty() id!: string;
}

class ScheduleRow {
  @ApiProperty({ type: ScheduleVehicle }) vehicle!: ScheduleVehicle;
  @ApiProperty({ type: [ScheduleBooking] }) bookings!: ScheduleBooking[];
  @ApiProperty({ type: [ScheduleMaintenance] }) maintenance!: ScheduleMaintenance[];
}

export class VehicleSchedule {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ type: [ScheduleRow] }) items!: ScheduleRow[];
}

export class VehiclePage {
  @ApiProperty({ type: [VehicleView] }) items!: VehicleView[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}

export class ListVehiclesQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() modelId?: string;
  @ApiPropertyOptional({ description: 'Tìm theo biển số' }) @IsOptional() @IsString() @MaxLength(20) q?: string;
}

export class CreateVehicleDto {
  @ApiProperty() @IsUUID() modelId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty() @IsString() @Matches(PLATE) plate!: string;
  @ApiProperty({ description: 'Số khung 17 ký tự, bắt buộc theo ERD (vehicle.vin NOT NULL)' }) @IsString() @Matches(VIN) vin!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) color?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) odo?: number;
}

export class UpdateVehicleDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(PLATE) plate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(VIN) vin?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) color?: string;
}

export class AddDocumentDto {
  @ApiProperty({ enum: DOCUMENT_TYPES }) @IsIn(DOCUMENT_TYPES) docType!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(60) docNumber!: string;
  @ApiPropertyOptional({ description: 'YYYY-MM-DD' }) @IsOptional() @IsString() issuedAt?: string;
  @ApiPropertyOptional({ description: 'YYYY-MM-DD; bắt buộc với đăng kiểm, BH TNDS; bỏ trống nghĩa là không có hạn' }) @IsOptional() @IsString() validUntil?: string;
}

export class RetireDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(5) @MaxLength(300) reason?: string;
}

export class ReadingsDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(9_999_999) odo?: number;
  @ApiPropertyOptional({ description: 'Chỉ lưu vết; C2 lấy mức đo lúc kiểm tra sẵn sàng (D-44)' }) @IsOptional() @IsInt() @Min(0) @Max(100) energyLevel?: number;
}

