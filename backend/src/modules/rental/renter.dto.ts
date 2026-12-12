import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PageQuery } from '../../platform/pagination';
import { CustomerRisk } from './orders.dto';

export const DOC_TYPES = ['CCCD', 'GPLX'] as const;
export const LICENSE_CLASSES = ['A1', 'A', 'B1', 'B', 'C1', 'C', 'D1', 'D2', 'D', 'A2', 'B2'] as const;
// Hạng mô tô không có thời hạn nên GPLX không có ngày hết hạn.
export const UNLIMITED_CLASSES: string[] = ['A1', 'A', 'A2'];

export class CustomerQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'NVVH: số điện thoại đầy đủ' }) @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @ApiPropertyOptional({ description: 'NVVH: số giấy tờ đầy đủ' }) @IsOptional() @IsString() @MaxLength(30) docNumber?: string;
  @ApiPropertyOptional({ description: 'IT Admin: tìm theo tên, số điện thoại, email' }) @IsOptional() @IsString() @MaxLength(100) q?: string;
}

export class CreateCustomerDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) fullName!: string;
  @ApiProperty() @IsString() @MaxLength(20) phone!: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(255) email?: string;
}

export class CustomerView {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() phone!: string;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiPropertyOptional({ type: CustomerRisk, description: 'Chỉ NVVH; vắng khi chưa đủ dữ liệu' }) riskAssessment?: CustomerRisk;
  @ApiPropertyOptional({ description: 'Chỉ IT Admin' }) status?: string;
  @ApiPropertyOptional() version?: number;
  @ApiPropertyOptional() etag?: string;
  @ApiPropertyOptional() createdAt?: string;
  @ApiPropertyOptional({ nullable: true, type: String }) lastLoginAt?: string | null;
}

export class CustomerPage {
  @ApiProperty({ type: [CustomerView] }) items!: CustomerView[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}

export class IdentityDocumentDto {
  @ApiProperty({ enum: DOC_TYPES }) @IsIn(DOC_TYPES) type!: (typeof DOC_TYPES)[number];
  @ApiProperty() @IsUUID() frontFileId!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() backFileId?: string;
  @ApiProperty() @IsString() @MaxLength(30) docNumber!: string;
  @ApiPropertyOptional({ enum: LICENSE_CLASSES, description: 'Bắt buộc với GPLX' }) @IsOptional() @IsIn(LICENSE_CLASSES) licenseClass?: string;
  @ApiPropertyOptional({ description: 'ISO 8601 có múi giờ; bắt buộc với GPLX trừ hạng A1, A, A2' }) @IsOptional() @IsString() @MaxLength(40) expiresAt?: string;
  @ApiPropertyOptional({ description: 'yyyy-mm-dd; bắt buộc khi hồ sơ chưa có ngày sinh' }) @IsOptional() @IsString() @MaxLength(10) dateOfBirth?: string;
  @ApiPropertyOptional({ description: 'Bắt buộc true khi có rentalOrderId' }) @IsOptional() @IsBoolean() identityMatch?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsUUID() rentalOrderId?: string;
}

export class IdentityDocumentView {
  @ApiProperty() id!: string;
  @ApiProperty() type!: string;
  @ApiProperty() docNumberMasked!: string;
  @ApiProperty({ nullable: true, type: String }) expiresAt!: string | null;
  @ApiProperty({ nullable: true, type: String }) rentalOrderId!: string | null;
  @ApiProperty({ nullable: true, type: Boolean }) ageOk!: boolean | null;
  @ApiProperty({ nullable: true, type: Boolean }) licenseOk!: boolean | null;
  @ApiProperty() documentsVerified!: boolean;
}

export class ReadinessCondition {
  @ApiProperty() code!: string;
  @ApiProperty() ok!: boolean;
}

export class HandoverReadinessView {
  @ApiProperty() orderId!: string;
  @ApiProperty() ready!: boolean;
  @ApiProperty({ type: [ReadinessCondition] }) conditions!: ReadinessCondition[];
}
