import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PageQuery } from '../../platform/pagination';

export class DepositListQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'Nhiều trạng thái cách nhau bằng dấu phẩy' }) @IsOptional() @IsString() @MaxLength(100) status?: string;
  @ApiPropertyOptional({ enum: ['true'] }) @IsOptional() @IsIn(['true']) overdue?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
}

export class WriteOffDto {
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(500) reason!: string;
}

export class WrittenOffView {
  @ApiProperty() by!: string;
  @ApiProperty() byName!: string;
  @ApiProperty({ nullable: true, type: String }) at!: string | null;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
}

export class DepositDeduction {
  @ApiProperty() id!: string;
  @ApiProperty() reason!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() status!: string;
}

export class DebtReminder {
  @ApiProperty() at!: string;
  @ApiProperty() byName!: string;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
}

export class RemindDebtDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class DepositRecord {
  @ApiPropertyOptional({ type: [DebtReminder] }) reminders?: DebtReminder[];
  @ApiProperty() id!: string;
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() deductedAmount!: number;
  @ApiProperty() holdbackAmount!: number;
  @ApiProperty({ nullable: true, type: String }) holdbackUntil!: string | null;
  @ApiProperty({ description: 'Công nợ còn lại' }) debtAmount!: number;
  @ApiProperty({ nullable: true, type: String }) debtSince!: string | null;
  @ApiProperty() overdueDebt!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({ nullable: true, type: WrittenOffView }) writtenOff!: WrittenOffView | null;
  @ApiProperty({ type: [DepositDeduction] }) deductions!: DepositDeduction[];
}

export class DepositPage {
  @ApiProperty({ type: [DepositRecord] }) items!: DepositRecord[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}
