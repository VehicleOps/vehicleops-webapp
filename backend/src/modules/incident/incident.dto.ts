import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PageQuery } from '../../platform/pagination';
import { ACTIONS, PRIORITIES, SEVERITIES, type Tier } from '../ai/rp01';

const TYPES = ['DAMAGE', 'ACCIDENT', 'BREAKDOWN', 'VEHICLE_LOST', 'OTHER'] as const;
export const MAX_PHOTOS = 6;

class IncidentPhotosDto {
  @ApiPropertyOptional({ type: [String], maxItems: MAX_PHOTOS, uniqueItems: true })
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_PHOTOS) @ArrayUnique() @IsUUID('all', { each: true }) photoFileIds?: string[];
}

export class ReportIncidentDto extends IncidentPhotosDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Mã sự cố do thiết bị sinh khi ngoại tuyến' }) @IsOptional() @IsUUID() id?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Bắt buộc với khách hàng' }) @IsOptional() @IsUUID() rentalOrderId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() vehicleId?: string;
  @ApiProperty({ enum: TYPES }) @IsIn(TYPES) type!: (typeof TYPES)[number];
  @ApiProperty({ minLength: 5 }) @IsString() @MinLength(5) description!: string;
}

export class VerifyIncidentDto extends IncidentPhotosDto {
  @ApiProperty({ minLength: 5 }) @IsString() @MinLength(5) findings!: string;
}

const DECISIONS = ['APPROVE', 'ADJUST', 'REJECT'] as const;

export class DecideIncidentDto {
  @ApiProperty({ enum: DECISIONS }) @IsIn(DECISIONS) decision!: (typeof DECISIONS)[number];
  @ApiPropertyOptional({ enum: SEVERITIES }) @IsOptional() @IsIn(SEVERITIES) severity?: Tier['severity'];
  @ApiPropertyOptional({ enum: PRIORITIES }) @IsOptional() @IsIn(PRIORITIES) priority?: Tier['priority'];
  @ApiPropertyOptional({ maxLength: 500, description: 'Hướng xử lý' }) @IsOptional() @IsString() @MaxLength(500) action?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() unrecoverable?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() blocksOperation?: boolean;
  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 200_000_000 }) @IsOptional() @IsInt() @Min(0) @Max(200_000_000) deductionAmount?: number;
  @ApiPropertyOptional({ minLength: 3, maxLength: 1000, description: 'Bắt buộc khi ADJUST, REJECT' }) @IsOptional() @IsString() @MaxLength(1000) reason?: string;
  @ApiPropertyOptional({ maxLength: 1000 }) @IsOptional() @IsString() @MaxLength(1000) customerMessage?: string;
}

class DecisionView {
  @ApiProperty({ enum: DECISIONS }) decision!: string;
  @ApiProperty() severity!: string;
  @ApiProperty() priority!: string;
  @ApiProperty() action!: string;
  @ApiProperty() blocksOperation!: boolean;
  @ApiPropertyOptional() unrecoverable?: boolean;
  @ApiProperty() deductionAmount!: number;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty() decidedBy!: string;
  @ApiProperty() decidedByName!: string;
  @ApiProperty() decidedAt!: string;
}

class VerificationView {
  @ApiProperty() findings!: string;
  @ApiProperty() by!: string;
  @ApiProperty() at!: string;
}

class ProposalTier implements Tier {
  @ApiProperty({ enum: SEVERITIES }) severity!: Tier['severity'];
  @ApiProperty({ enum: PRIORITIES }) priority!: Tier['priority'];
  @ApiProperty({ enum: ACTIONS }) suggestedAction!: Tier['suggestedAction'];
  @ApiProperty() blocksOperation!: boolean;
  @ApiProperty() rationale!: string;
}

class ModelProposal extends ProposalTier {
  @ApiProperty({ minimum: 0, maximum: 1 }) confidence!: number;
}

export class ProposalView extends ProposalTier {
  @ApiProperty() incidentId!: string;
  @ApiProperty() modelVersion!: string;
  @ApiProperty() generatedBy!: string;
  @ApiProperty() aiAvailable!: boolean;
  @ApiProperty({ type: ProposalTier }) baseline!: ProposalTier;
  @ApiProperty({ type: ModelProposal, nullable: true }) ai!: ModelProposal | null;
}

export class ListIncidentsQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() rentalOrderId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
}

export class DisputeIncidentDto {
  @ApiProperty() @IsString() @MaxLength(2000) reason!: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(MAX_PHOTOS) @IsUUID(undefined, { each: true }) photoFileIds?: string[];
}

export class ResolveDisputeDto {
  @ApiProperty({ enum: ['UPHOLD', 'ADJUST'] }) @IsIn(['UPHOLD', 'ADJUST']) outcome!: 'UPHOLD' | 'ADJUST';
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(200_000_000) newAmount?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) customerMessage?: string;
}

export class IncidentDisputeView {
  @ApiProperty() id!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ type: [String] }) photoFileIds!: string[];
  @ApiProperty({ enum: ['OPEN', 'RESOLVED'] }) status!: string;
  @ApiProperty() createdAt!: string;
  @ApiPropertyOptional() resolvedByName?: string;
  @ApiPropertyOptional() resolvedAt?: string;
}

export class CustomerIncidentResult {
  @ApiProperty() action!: string;
  @ApiProperty() deductionAmount!: number;
  @ApiProperty({ type: String, nullable: true }) message!: string | null;
}

export class CustomerDispute {
  @ApiProperty({ enum: ['OPEN', 'RESOLVED'] }) status!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ type: String, nullable: true }) response!: string | null;
}

export class IncidentView {
  @ApiPropertyOptional({ type: [IncidentDisputeView] }) disputes?: IncidentDisputeView[];
  @ApiPropertyOptional({ type: CustomerIncidentResult, nullable: true }) result?: CustomerIncidentResult | null;
  @ApiPropertyOptional({ type: CustomerDispute, nullable: true }) dispute?: CustomerDispute | null;
  @ApiPropertyOptional({ type: String, nullable: true }) disputeDeadlineAt?: string | null;
  @ApiPropertyOptional() canDispute?: boolean;
  @ApiPropertyOptional() canAccept?: boolean;
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) rentalOrderId!: string | null;
  @ApiProperty() type!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: [String] }) photoFileIds!: string[];
  @ApiProperty() status!: string;
  @ApiProperty() version!: number;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: [String] }) allowedActions!: string[];
  @ApiPropertyOptional({ type: [String] }) blockedActions?: string[];
  @ApiPropertyOptional({ type: DecisionView }) decision?: DecisionView;
  @ApiPropertyOptional() vehicleId?: string;
  @ApiPropertyOptional() vehiclePlate?: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Chỉ nội bộ; khách thuê của đơn liên quan' }) customerName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Chỉ nội bộ; người trả xe khi khác khách thuê' }) returnedByName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Chỉ nội bộ; nhân viên nhận xe lại' }) receivedByName?: string | null;
  @ApiPropertyOptional() branchId?: string;
  @ApiPropertyOptional() source?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) reportedBy?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Chỉ nội bộ, chỉ ở chi tiết' }) recordedByName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Chỉ nội bộ, chỉ ở chi tiết' }) verifiedByName?: string | null;
  @ApiPropertyOptional() severity?: string;
  @ApiPropertyOptional() priority?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) verifyDeadlineAt?: string | null;
  @ApiPropertyOptional({ type: VerificationView, nullable: true }) verification?: VerificationView | null;
  @ApiPropertyOptional({ type: ProposalTier }) proposal?: ProposalTier;
}

export class IncidentPage {
  @ApiProperty({ type: [IncidentView] }) items!: IncidentView[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}
