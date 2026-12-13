import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export const INSPECTION_TYPES = ['PICKUP', 'RETURN'] as const;
export const GROUPS = ['ODO', 'NHIEN_LIEU', 'NGOAI_THAT', 'AN_TOAN', 'NOI_THAT', 'PHU_KIEN'] as const;
export type Group = (typeof GROUPS)[number];
export const CONDITIONS = ['OK', 'DAMAGED'] as const;

export class OpenInspectionDto {
  @ApiProperty() @IsUUID() rentalOrderId!: string;
  @ApiProperty({ enum: INSPECTION_TYPES }) @IsIn(INSPECTION_TYPES) type!: (typeof INSPECTION_TYPES)[number];
}

export class SectionItemDto {
  @ApiProperty() @Matches(/^[A-Z0-9_]{1,30}$/) code!: string;
  @ApiProperty({ enum: CONDITIONS }) @IsIn(CONDITIONS) condition!: (typeof CONDITIONS)[number];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) note?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID(undefined, { each: true }) photoFileIds?: string[];
}

export class SectionDto {
  @ApiProperty({ type: [SectionItemDto] }) @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => SectionItemDto) items!: SectionItemDto[];
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(20) @IsUUID(undefined, { each: true }) photoFileIds!: string[];
  @ApiPropertyOptional({ description: 'Bắt buộc ở nhóm ODO' }) @IsOptional() @IsInt() @Min(0) @Max(9_999_999) odo?: number;
  @ApiPropertyOptional({ description: 'Bắt buộc ở nhóm NHIEN_LIEU' }) @IsOptional() @IsInt() @Min(0) @Max(100) energyLevel?: number;
}

export class ReasonDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(500) reason!: string;
}

export class SectionItemView {
  @ApiProperty() code!: string;
  @ApiProperty() condition!: string;
  @ApiPropertyOptional() note?: string;
}

export class SectionView {
  @ApiProperty({ type: [SectionItemView] }) items!: SectionItemView[];
  @ApiProperty({ type: [String] }) photoFileIds!: string[];
  @ApiPropertyOptional() odo?: number;
  @ApiPropertyOptional() energyLevel?: number;
}

export class ObjectionView {
  @ApiProperty() reason!: string;
}

export class Difference {
  @ApiProperty() group!: string;
  @ApiProperty() code!: string;
  @ApiProperty() before!: string;
  @ApiProperty() after!: string;
  @ApiProperty({ nullable: true, type: String }) note!: string | null;
  @ApiProperty({ type: [String] }) photoFileIds!: string[];
}

export class DiffView {
  @ApiProperty() inspectionId!: string;
  @ApiProperty() pickupInspectionId!: string;
  @ApiProperty({ type: [Difference] }) differences!: Difference[];
  @ApiProperty() odoDelta!: number;
}

export class InspectionView {
  @ApiProperty({ nullable: true, type: String }) handoverVehicle!: string | null;
  @ApiProperty() id!: string;
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty({ enum: INSPECTION_TYPES }) type!: string;
  @ApiProperty() status!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [String] }) groups!: string[];
  @ApiProperty({ type: 'object', additionalProperties: { $ref: '#/components/schemas/SectionView' } }) sections!: Record<string, SectionView>;
  @ApiProperty({ nullable: true, type: ObjectionView }) objection!: ObjectionView | null;
  @ApiProperty() escalated!: boolean;
  @ApiProperty({ nullable: true, type: String }) voidReason!: string | null;
  @ApiProperty({ nullable: true, type: String }) customerSignatureFileId!: string | null;
  @ApiProperty({ type: [String] }) allowedActions!: string[];
}
