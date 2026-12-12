import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class ReturnVehicleDto {
  @ApiProperty() @IsInt() @Min(0) @Max(9_999_999) odo!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(100) energyLevel!: number;
}

export class ManagerNoteDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(500) note!: string;
}

export class ManagerDecision {
  @ApiProperty({ enum: ['CONFIRM_WITH_OBJECTION', 'REQUEST_REVISION'] }) kind!: string;
  @ApiProperty() decidedBy!: string;
  @ApiProperty() decidedByName!: string;
  @ApiProperty() decidedAt!: string;
}

export class ManagerDecisionResult {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() etag!: string;
  @ApiProperty({ type: ManagerDecision }) decision!: ManagerDecision;
}
