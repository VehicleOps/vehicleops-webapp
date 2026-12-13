import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

class Ratings {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(5) vehicle?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(5) staff?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(5) overall?: number;
}

export class ReviewComments {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) vehicle?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) staff?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) overall?: string;
}

export class CreateReviewDto {
  @ApiProperty() @IsInt() @Min(1) @Max(5) rating!: number;
  @ApiPropertyOptional({ type: Ratings }) @IsOptional() @IsObject() @ValidateNested() @Type(() => Ratings) ratings?: Ratings;
  @ApiPropertyOptional({ type: ReviewComments }) @IsOptional() @IsObject() @ValidateNested() @Type(() => ReviewComments) comments?: ReviewComments;
}

export class ReviewView {
  @ApiProperty() id!: string;
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() rating!: number;
  @ApiProperty() createdAt!: string;
}

export class TimelineItem {
  @ApiProperty() at!: string;
  @ApiProperty() entityType!: string;
  @ApiProperty() entityId!: string;
  @ApiProperty() transition!: string;
  @ApiProperty({ type: String, nullable: true }) label!: string | null;
  @ApiProperty({ type: String, nullable: true }) from!: string | null;
  @ApiProperty({ type: String, nullable: true }) to!: string | null;
  @ApiProperty() actor!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) actorName?: string | null;
}

export class OrderTimeline {
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty({ type: [TimelineItem] }) items!: TimelineItem[];
}

export class VehicleTimeline {
  @ApiProperty() vehicleId!: string;
  @ApiProperty({ type: [TimelineItem] }) items!: TimelineItem[];
}

export class ReportQuery {
  @ApiPropertyOptional() @IsOptional() @IsISO8601() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601() to?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() compareTo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() compare?: string;
}

export class Kpi {
  @ApiProperty({ type: Number, nullable: true }) value!: number | null;
  @ApiProperty({ type: Number, nullable: true }) previous!: number | null;
  @ApiProperty({ type: Number, nullable: true }) changePercent!: number | null;
}

export class SeriesPoint {
  @ApiProperty() date!: string;
  @ApiProperty() revenue!: number;
  @ApiProperty() orders!: number;
  @ApiProperty() incidents!: number;
}

export class OperationsReport {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ type: [String] }) branchIds!: string[];
  @ApiProperty() empty!: boolean;
  @ApiProperty({ type: 'object', additionalProperties: { $ref: '#/components/schemas/Kpi' } }) kpis!: Record<string, Kpi>;
  @ApiProperty({ type: [SeriesPoint] }) series!: SeriesPoint[];
}

export class RatingCount {
  @ApiProperty() rating!: number;
  @ApiProperty() count!: number;
}

export class ReviewStat {
  @ApiProperty() count!: number;
  @ApiProperty({ type: Number, nullable: true }) average!: number | null;
  @ApiProperty({ type: [RatingCount] }) distribution!: RatingCount[];
}

export class RecentComment {
  @ApiProperty() rating!: number;
  @ApiProperty({ type: ReviewComments }) comments!: ReviewComments;
  @ApiProperty() at!: string;
  @ApiProperty() branchId!: string;
}

export class ReviewsReport {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ type: [String] }) branchIds!: string[];
  @ApiProperty({ type: ReviewStat }) current!: ReviewStat;
  @ApiProperty({ type: ReviewStat }) previous!: ReviewStat;
  @ApiProperty({ type: [RecentComment] }) recentComments!: RecentComment[];
}
