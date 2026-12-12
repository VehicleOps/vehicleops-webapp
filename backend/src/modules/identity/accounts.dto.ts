import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { PageQuery } from '../../platform/pagination';

const PHONE = /^(\+84|0)[\d\s.-]{9,12}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class AccountView {
  @ApiProperty() id!: string;
  @ApiProperty() staffCode!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() email!: string;
  @ApiProperty() phone!: string;
  @ApiProperty({ nullable: true, type: String }) role!: string | null;
  @ApiProperty({ type: [String] }) roles!: string[];
  @ApiProperty({ type: [String] }) branchIds!: string[];
  @ApiProperty({ enum: ['ACTIVE', 'LOCKED'] }) status!: string;
  @ApiProperty() version!: number;
  @ApiProperty() etag!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ nullable: true, type: String }) lastLoginAt!: string | null;
}

export class AccountWithRevoked extends AccountView {
  @ApiProperty() sessionsRevoked!: number;
}

export class ListAccountsQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) role?: string;
}

export class CreateAccountDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) fullName!: string;
  @ApiProperty() @IsString() @Matches(EMAIL) @MaxLength(255) email!: string;
  @ApiProperty({ description: 'Bắt buộc theo ERD (account.phone NOT NULL)' }) @IsString() @Matches(PHONE) phone!: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(4) @IsString({ each: true }) roles?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) role?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID(undefined, { each: true }) branchIds?: string[];
}

export class UpdateAccountDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(150) fullName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(EMAIL) @MaxLength(255) email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(PHONE) phone?: string;
}

export class LockAccountDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MinLength(5) @MaxLength(300) reason!: string;
}

export class RoleAssignmentDto {
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(4) @IsString({ each: true }) roles?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) role?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID(undefined, { each: true }) branchIds?: string[];
}

export class PasswordResetSent {
  @ApiProperty() sentTo!: string;
  @ApiProperty() expiresInMinutes!: number;
}

export class AccountPage {
  @ApiProperty({ type: [AccountView] }) items!: AccountView[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}

