import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Min } from 'class-validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateShiftDto {
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty({ description: 'YYYY-MM-DD theo giờ Việt Nam' }) @IsString() date!: string;
  @ApiProperty({ description: 'HH:mm' }) @Matches(TIME) startTime!: string;
  @ApiProperty({ description: 'HH:mm; không sau giờ bắt đầu thì là ngày hôm sau' }) @Matches(TIME) endTime!: string;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true }) staffIds!: string[];
}

export class ShiftView {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() date!: string;
  @ApiProperty() startTime!: string;
  @ApiProperty() endTime!: string;
  @ApiProperty({ type: [String] }) staffIds!: string[];
}

export class ShiftList {
  @ApiProperty({ type: [ShiftView] }) items!: ShiftView[];
  @ApiProperty() meta!: { total: number };
}

export class CashPaymentDto {
  @ApiProperty() @IsUUID() rentalOrderId!: string;
  // DEPOSIT thu cọc, DEPOSIT_REFUND chi hoàn. Thu công nợ làm cùng phần quyết toán khi nhận lại xe.
  @ApiProperty({ enum: ['DEPOSIT', 'DEPOSIT_REFUND'] }) @IsIn(['DEPOSIT', 'DEPOSIT_REFUND']) purpose!: 'DEPOSIT' | 'DEPOSIT_REFUND';
  @ApiProperty() @IsInt() @Min(1) amount!: number;
  @ApiPropertyOptional({ enum: ['CASH'], default: 'CASH' }) @IsOptional() @IsIn(['CASH']) method?: 'CASH';
}

export class CashPaymentView {
  @ApiProperty() paymentId!: string;
  @ApiProperty() method!: string;
  @ApiProperty() purpose!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() shiftId!: string;
  @ApiProperty() depositStatus!: string;
}

export class PaymentView {
  @ApiProperty() id!: string;
  @ApiProperty() purpose!: string;
  @ApiProperty() direction!: string;
  @ApiProperty() method!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() status!: string;
  @ApiProperty() createdAt!: string;
}

export class DepositDetailView {
  @ApiProperty() id!: string;
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() heldAmount!: number;
  @ApiProperty() refundAmount!: number;
  @ApiProperty() deductedAmount!: number;
  @ApiProperty() holdbackAmount!: number;
  @ApiProperty() debtAmount!: number;
  @ApiProperty({ description: 'Tiền mặt còn chờ khách nhận tại quầy' }) pendingCashRefund!: number;
  @ApiProperty({ type: [PaymentView] }) payments!: PaymentView[];
}

export class RefundView {
  @ApiProperty() id!: string;
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() amount!: number;
  @ApiProperty({ enum: ['ORDER_CANCELLED'] }) reason!: string;
  @ApiProperty() channel!: string;
  @ApiProperty({ enum: ['PENDING', 'SUCCEEDED'] }) status!: string;
  @ApiProperty({ nullable: true, type: String }) completedAt!: string | null;
  @ApiProperty({ nullable: true, type: String }) completedByName!: string | null;
}

export class RefundList {
  @ApiProperty({ type: [RefundView] }) items!: RefundView[];
  @ApiProperty() meta!: { total: number };
}
