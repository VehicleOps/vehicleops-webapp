import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

const PHONE = /^[\d\s.+-]{8,20}$/;

export class BranchManager {
  @ApiProperty() id!: string;
  @ApiProperty() staffCode!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
}

export class BranchView {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() address!: string;
  @ApiProperty() phone!: string;
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE'] }) status!: string;
  @ApiProperty() version!: number;
  @ApiProperty() etag!: string;
  @ApiPropertyOptional({ type: BranchManager, nullable: true, description: 'Chỉ nhân viên thấy (C-75)' }) manager?: BranchManager | null;
  @ApiPropertyOptional({ description: 'Chỉ nhân viên thấy' }) vehicleCount?: number;
}

export class BranchList {
  @ApiProperty({ type: [BranchView] }) items!: BranchView[];
  @ApiProperty() meta!: { total: number };
}

export class CreateBranchDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) name!: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(255) address!: string;
  @ApiProperty({ description: 'Bắt buộc theo ERD (branch.phone NOT NULL)' }) @IsString() @Matches(PHONE) phone!: string;
}

export class UpdateBranchDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(150) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(255) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(PHONE) phone?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] }) @IsOptional() @IsIn(['ACTIVE', 'INACTIVE']) status?: 'ACTIVE' | 'INACTIVE';
}

export class SetManagerDto {
  @ApiProperty() @IsUUID() staffId!: string;
}
