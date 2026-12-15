import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, ValidateIf, Matches, Max, Min } from 'class-validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateShiftDto {
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty({ description: 'YYYY-MM-DD theo giờ Việt Nam' }) @IsString() date!: string;
  @ApiProperty({ description: 'HH:mm' }) @Matches(TIME) startTime!: string;
  @ApiProperty({ description: 'HH:mm; không sau giờ bắt đầu thì là ngày hôm sau' }) @Matches(TIME) endTime!: string;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true }) staffIds!: string[];
}

export class OpenShiftDto {
  @ApiProperty({ minimum: 0, maximum: 999999999999 }) @IsInt() @Min(0) @Max(999999999999) openingBalance!: number;
}

export class CurrentShiftView {
  @ApiProperty({ type: String, nullable: true }) shiftId!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Chưa mở két thì trả null' }) openingBalance!: number | null;
  @ApiProperty({ type: Number, nullable: true }) balance!: number | null;
  @ApiProperty({ type: String, nullable: true }) pendingHandoverId!: string | null;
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

export const CASH_PURPOSES = ['DEPOSIT', 'RENTAL', 'CHARGE', 'DEBT', 'DEPOSIT_REFUND', 'RENTAL_REFUND'] as const;

export class CashPaymentDto {
  @ApiProperty() @IsUUID() rentalOrderId!: string;
  // DEPOSIT thu cọc, RENTAL thu tiền thuê, CHARGE trả một khoản phí, DEBT trả công nợ, DEPOSIT_REFUND chi hoàn cọc, RENTAL_REFUND chi tiền thuê chờ hoàn (D-45).
  @ApiProperty({ enum: CASH_PURPOSES }) @IsIn(CASH_PURPOSES) purpose!: (typeof CASH_PURPOSES)[number];
  @ApiPropertyOptional({ description: 'Bắt buộc khi purpose là CHARGE' }) @ValidateIf((o: CashPaymentDto) => o.purpose === 'CHARGE') @IsUUID() orderChargeId?: string;
  @ApiProperty() @IsInt() @Min(1) amount!: number;
  @ApiPropertyOptional({ enum: ['CASH'], default: 'CASH' }) @IsOptional() @IsIn(['CASH']) method?: 'CASH';
}

export class CashPaymentView {
  @ApiPropertyOptional({ description: 'Công nợ còn lại sau khi trả (purpose DEBT)' }) debtAmount?: number;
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

export class DeductionView {
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() status!: string;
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
  @ApiProperty({ nullable: true, type: String }) holdbackUntil!: string | null;
  @ApiProperty({ type: [DeductionView] }) deductions!: DeductionView[];
  @ApiProperty({ description: 'Tiền thuê còn phải thu trước khi giao xe' }) rentalFeeDue!: number;
  @ApiProperty({ description: 'Đang giữ cọc dự phòng và còn sự cố chờ xử lý' }) awaitingIncident!: boolean;
  @ApiProperty({ description: 'Tiền mặt còn chờ khách nhận tại quầy' }) pendingCashRefund!: number;
  @ApiProperty({ description: 'Tiền thuê của đơn đã hủy còn chờ khách nhận tại quầy (D-45)' }) pendingRentalRefund!: number;
  @ApiProperty({ type: [PaymentView] }) payments!: PaymentView[];
}

export class RefundView {
  @ApiProperty() id!: string;
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() amount!: number;
  @ApiProperty({ enum: ['ORDER_CANCELLED', 'DEPOSIT_SETTLEMENT'] }) reason!: string;
  @ApiProperty() channel!: string;
  @ApiProperty({ enum: ['PENDING', 'SUCCEEDED'] }) status!: string;
  @ApiProperty({ nullable: true, type: String }) completedAt!: string | null;
  @ApiProperty({ nullable: true, type: String }) completedByName!: string | null;
}

export class RefundList {
  @ApiProperty({ type: [RefundView] }) items!: RefundView[];
  @ApiProperty() meta!: { total: number };
}
