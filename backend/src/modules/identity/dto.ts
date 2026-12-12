import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';

const PHONE = /^(\+84|0)[\d\s.-]{9,12}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class LoginDto {
  @ApiProperty({ description: 'Email hoặc số điện thoại' }) @IsString() @IsNotEmpty() @MaxLength(255) identifier!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(512) password!: string;
  @ApiPropertyOptional({ enum: ['customer', 'internal'] }) @IsOptional() @IsIn(['customer', 'internal']) audience?: 'customer' | 'internal';
}

export class ConsentItemDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(50) purpose!: string;
  @ApiProperty() @IsInt() versionNo!: number;
}

export class RegisterDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) fullName!: string;
  @ApiProperty() @IsString() @Matches(PHONE) phone!: string;
  @ApiProperty() @IsString() @Matches(EMAIL) @MaxLength(255) email!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(512) password!: string;
  @ApiProperty({ type: [ConsentItemDto], description: 'Chỉ những mục đích khách chủ động đồng ý (BR-L11)' })
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ConsentItemDto) consents!: ConsentItemDto[];
}

export class PasswordResetRequestDto {
  @ApiProperty({ description: 'Email hoặc số điện thoại' }) @IsString() @IsNotEmpty() @MaxLength(255) identifier!: string;
}

export class PasswordResetConfirmDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(200) token!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(512) newPassword!: string;
}

export class SwitchRoleDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(20) role!: string;
}

export class UpdateMeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(150) fullName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(PHONE) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(EMAIL) @MaxLength(255) email?: string;
}

export class ChangePasswordDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(512) currentPassword!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(512) newPassword!: string;
}

export class MeView {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Vai trò đang dùng của phiên' }) role!: string | null;
  @ApiProperty({ type: [String] }) roles!: string[];
  @ApiProperty() requiresRoleSelection!: boolean;
  @ApiProperty({ enum: ['customer', 'internal'] }) aud!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ type: [String] }) branchIds!: string[];
  @ApiProperty({ enum: ['ACTIVE', 'LOCKED'] }) status!: string;
  @ApiProperty() version!: number;
}

export class LoginResponse {
  @ApiProperty({ nullable: true, type: String, description: 'null khi tài khoản nội bộ chưa có vai trò hoặc chi nhánh dùng được (không cấp phiên, UC-02 4b)' }) accessToken!: string | null;
  @ApiProperty() tokenType!: 'Bearer';
  @ApiProperty() expiresIn!: number;
  @ApiProperty() aud!: string;
  @ApiProperty({ nullable: true, type: String }) activeRole!: string | null;
  @ApiProperty({ type: MeView }) user!: MeView;
}

export class RefreshResponse {
  @ApiProperty() accessToken!: string;
  @ApiProperty() tokenType!: 'Bearer';
  @ApiProperty() expiresIn!: number;
  @ApiProperty() aud!: string;
  @ApiProperty({ nullable: true, type: String }) activeRole!: string | null;
}

export class RegisterResponse {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
}

export class SwitchRoleResponse {
  @ApiProperty() activeRole!: string;
  @ApiProperty({ type: [String] }) roles!: string[];
  @ApiProperty() aud!: string;
}
