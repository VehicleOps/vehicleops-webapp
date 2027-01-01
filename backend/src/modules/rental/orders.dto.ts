import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PageQuery } from '../../platform/pagination';
import { CANCEL_CAUSES, type CancelCause } from '../finance/pending-refund';

export const ORDER_SORTS = ['createdAt', '-createdAt', 'pickupAt', '-pickupAt', 'returnAt', '-returnAt'] as const;

export class ListOrdersQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'Một hoặc nhiều trạng thái, cách nhau dấu phẩy' }) @IsOptional() @IsString() @MaxLength(200) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional({ description: 'Tên, số điện thoại khách hoặc biển số (chỉ nhân viên)' }) @IsOptional() @IsString() @MaxLength(60) q?: string;
  @ApiPropertyOptional({ description: 'Ngày nhận từ, YYYY-MM-DD' }) @IsOptional() @IsString() from?: string;
  @ApiPropertyOptional({ description: 'Ngày nhận đến, YYYY-MM-DD' }) @IsOptional() @IsString() to?: string;
  @ApiPropertyOptional({ enum: ORDER_SORTS, default: '-createdAt' }) @IsOptional() @IsString() sort?: string;
}

export class VehicleSwapDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() vehicleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() vehicleModelId?: string;
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(500) reason!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) customerMessage?: string;
}

class SwapVehicle {
  @ApiProperty() id!: string;
  @ApiProperty() plate!: string;
}

class SwapModel {
  @ApiProperty() vehicleModelId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() dailyRate!: number;
  @ApiProperty() rateDifference!: number;
}

export class SwapOptions {
  @ApiProperty({ type: [SwapVehicle] }) sameModel!: SwapVehicle[];
  @ApiProperty({ type: [SwapModel] }) otherModels!: SwapModel[];
}

export class OrderPriceView {
  @ApiProperty() dailyRate!: number;
  @ApiProperty() hourlyRate!: number;
  @ApiProperty() days!: number;
  @ApiProperty() extraHours!: number;
  @ApiProperty() rentalAmount!: number;
  @ApiProperty() depositAmount!: number;
  @ApiProperty() oneWayFee!: number;
}

export class OrderDepositView {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() holdbackAmount!: number;
  @ApiProperty() deductedAmount!: number;
  @ApiProperty() debtAmount!: number;
  @ApiProperty() refundAmount!: number;
  @ApiProperty({ nullable: true, type: String }) holdbackUntil!: string | null;
  @ApiProperty() awaitingIncident!: boolean;
}

export class OrderVehicleView {
  @ApiProperty() plate!: string;
  @ApiProperty() modelName!: string;
}

export class CustomerRisk {
  @ApiProperty() score!: number;
  @ApiProperty() threshold!: number;
}

export class OrderView {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'Trạng thái FSM; giao diện hiển thị nhãn tiếng Việt' }) status!: string;
  @ApiProperty() version!: number;
  @ApiProperty() customerId!: string;
  @ApiProperty() channel!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty() vehicleModelId!: string;
  @ApiProperty({ nullable: true, type: String }) vehicleId!: string | null;
  @ApiProperty({ nullable: true, type: OrderVehicleView, description: 'Khách chỉ thấy sau khi đã giao xe (BR-S37)' }) vehicle!: OrderVehicleView | null;
  @ApiProperty() pickupBranchId!: string;
  @ApiProperty() returnBranchId!: string;
  @ApiProperty() pickupAt!: string;
  @ApiProperty() returnAt!: string;
  @ApiProperty({ nullable: true, type: String }) returnedAt!: string | null;
  @ApiProperty({ nullable: true, type: String }) holdExpiresAt!: string | null;
  @ApiProperty() lateFee!: number;
  @ApiProperty({ description: 'Tiền thuê còn phải thu trước khi giao xe' }) rentalFeeDue!: number;
  @ApiProperty() contractAccepted!: boolean;
  @ApiProperty() extensionAmount!: number;
  @ApiProperty() reviewed!: boolean;
  @ApiProperty({ nullable: true, type: String }) cancelReason!: string | null;
  @ApiProperty({ nullable: true, type: OrderPriceView, description: 'null khi đơn chưa chốt giá (chờ duyệt, bị từ chối)' }) priceSnapshot!: OrderPriceView | null;
  @ApiProperty({ nullable: true, type: OrderDepositView }) deposit!: OrderDepositView | null;
  @ApiProperty({ description: 'Tiền mặt còn chờ khách nhận tại quầy; lớn hơn 0 thì chưa hiện là đã hoàn cọc' }) pendingCashRefund!: number;
  @ApiProperty({ description: 'Tiền thuê của đơn đã hủy còn chờ khách nhận tại quầy (D-45)' }) pendingRentalRefund!: number;
  @ApiProperty({ nullable: true, type: String }) pickupInspectionId!: string | null;
  @ApiProperty({ nullable: true, type: String }) returnInspectionId!: string | null;
  @ApiProperty({ type: [String] }) allowedActions!: string[];
  @ApiPropertyOptional({ description: 'Chỉ nhân viên' }) customerName?: string;
  @ApiPropertyOptional({ description: 'Chỉ NVVH, ROM' }) customerPhone?: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Chỉ nhân viên; người trả xe khi khác khách thuê' }) returnedByName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Chỉ nhân viên; nhân viên nhận xe lại' }) receivedByName?: string | null;
  @ApiPropertyOptional({ type: CustomerRisk, nullable: true, description: 'Chỉ NVVH, ROM ở chi tiết đơn; null là chưa đủ dữ liệu' }) customerRisk?: CustomerRisk | null;
}

export class OrderPage {
  @ApiProperty({ type: [OrderView] }) items!: OrderView[];
  @ApiProperty() meta!: { total: number; page: number; pageSize: number };
}

export class RejectOrderDto {
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional({ enum: CANCEL_CAUSES, description: 'Bắt buộc với ROM; người khác không gửi' }) @IsOptional() @IsIn(CANCEL_CAUSES) cause?: CancelCause;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(3) @MaxLength(300) reason?: string;
}

export class CancellationQuoteQuery {
  @ApiPropertyOptional({ enum: CANCEL_CAUSES, description: 'Chỉ ROM; bỏ trống là CUSTOMER_REQUEST' }) @IsOptional() @IsIn(CANCEL_CAUSES) cause?: CancelCause;
}

export class CancellationQuoteView {
  @ApiProperty({ description: 'Tiền thuê đã thu sẽ hoàn đủ khi hủy (D-45)' }) rentalRefund!: number;
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() cancellable!: boolean;
  @ApiProperty() depositPaid!: number;
  @ApiProperty() forfeitAmount!: number;
  @ApiProperty() refundAmount!: number;
  @ApiProperty() policy!: { H: number; forfeitRate: number };
}

export class HistoryItem {
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() pickupAt!: string;
  @ApiProperty() returnAt!: string;
  @ApiProperty({ nullable: true, type: Number }) rentalAmount!: number | null;
}

export class RentalHistoryView {
  @ApiProperty() customer!: { id: string; fullName: string };
  @ApiProperty() summary!: { totalOrders: number; completedOrders: number; lateReturns: number; cancelledOrders: number; incidents: number; outstandingDebt: number };
  @ApiProperty({ type: [HistoryItem] }) items!: HistoryItem[];
  @ApiProperty() riskAssessment!: { score: number | null; threshold: number; requiresApproval: boolean; source: string };
}

export class ContractView {
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() termsVersion!: string;
  @ApiProperty() accepted!: boolean;
  @ApiProperty({ nullable: true, type: String }) acceptedAt!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Bản đã xác nhận, tải qua GET /files/{id}' }) fileId!: string | null;
  @ApiProperty({ type: [String] }) sections!: string[];
}

export class AcceptContractDto {
  @ApiPropertyOptional({ description: 'Phiên bản điều khoản đã đọc; lệch thì 422' }) @IsOptional() @IsString() @MaxLength(10) termsVersion?: string;
}
