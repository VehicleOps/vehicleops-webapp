import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateIf } from 'class-validator';
import { ENERGY_SOURCES, VEHICLE_TYPES, VehicleModelView } from '../fleet/models.dto';

export class AvailabilityQuery {
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty({ description: 'ISO 8601 có múi giờ' }) @IsString() @MaxLength(40) from!: string;
  @ApiProperty({ description: 'ISO 8601 có múi giờ' }) @IsString() @MaxLength(40) to!: string;
  @ApiPropertyOptional({ enum: VEHICLE_TYPES }) @IsOptional() @IsIn(VEHICLE_TYPES) vehicleType?: string;
  @ApiPropertyOptional({ enum: ENERGY_SOURCES }) @IsOptional() @IsIn(ENERGY_SOURCES) energySource?: string;
  @ApiPropertyOptional({ description: 'Mẫu đang xem; hết xe thì trả gợi ý mẫu cùng loại' }) @IsOptional() @IsUUID() vehicleModelId?: string;
}

export class AvailableModel extends VehicleModelView {
  @ApiProperty() available!: boolean;
}

export class ModelSuggestion {
  @ApiProperty() vehicleModelId!: string;
  @ApiProperty() brand!: string;
  @ApiProperty() modelName!: string;
  @ApiProperty() dailyRate!: number;
}

export class AvailabilityView {
  @ApiProperty() branchId!: string;
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ type: [AvailableModel] }) items!: AvailableModel[];
  @ApiProperty({ type: [ModelSuggestion] }) suggestions!: ModelSuggestion[];
  @ApiProperty({ type: [String], description: 'Chi nhánh khác còn xe, chỉ trả khi chi nhánh đang chọn hết' }) alternativeBranchIds!: string[];
}

export class QuoteDto {
  @ApiProperty() @IsUUID() vehicleModelId!: string;
  @ApiProperty() @IsUUID() pickupBranchId!: string;
  @ApiPropertyOptional({ description: 'Bỏ trống là trả tại chi nhánh nhận' }) @IsOptional() @IsUUID() returnBranchId?: string;
  @ApiProperty({ description: 'ISO 8601 có múi giờ' }) @IsString() @MaxLength(40) pickupAt!: string;
  @ApiProperty({ description: 'ISO 8601 có múi giờ' }) @IsString() @MaxLength(40) returnAt!: string;
}

export class QuoteView {
  @ApiProperty() vehicleModelId!: string;
  @ApiProperty() pickupBranchId!: string;
  @ApiProperty() returnBranchId!: string;
  @ApiProperty() pickupAt!: string;
  @ApiProperty() returnAt!: string;
  @ApiProperty() days!: number;
  @ApiProperty() extraHours!: number;
  @ApiProperty() dailyRate!: number;
  @ApiProperty() hourlyRate!: number;
  @ApiProperty() rentalAmount!: number;
  @ApiProperty() depositAmount!: number;
  @ApiProperty({ description: 'Phụ phí điều chuyển, 0 khi trả tại chi nhánh nhận' }) oneWayFee!: number;
  @ApiProperty() totalAmount!: number;
  @ApiProperty() priceListId!: string;
  @ApiProperty({ description: 'Tăng khi giá thuê hoặc mức cọc mới của mẫu xe hiệu lực' }) priceListVersion!: number;
  @ApiProperty() quotedAt!: string;
  @ApiProperty({ description: 'Số phút giữ chỗ chờ đặt cọc' }) holdMinutes!: number;
}

export class CreateOrderDto extends QuoteDto {
  @ApiPropertyOptional({ description: 'Bắt buộc khi NVVH đặt hộ; khách đặt thì bỏ qua' }) @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional({ description: 'Phiên bản giá khách đã xem; lệch thì 422 PRICE_CHANGED' }) @IsOptional() @IsInt() @Min(1) priceListVersion?: number;
}

export class ReservationAccepted {
  @ApiProperty() requestId!: string;
  @ApiProperty() status!: string;
}

// Báo giá đơn mới, hoặc báo giá gia hạn khi có `rentalOrderId`.
export class QuoteRequestDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() rentalOrderId?: string;
  @ApiPropertyOptional() @ValidateIf((o: QuoteRequestDto) => !o.rentalOrderId) @IsUUID() vehicleModelId?: string;
  @ApiPropertyOptional() @ValidateIf((o: QuoteRequestDto) => !o.rentalOrderId) @IsUUID() pickupBranchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() returnBranchId?: string;
  @ApiPropertyOptional() @ValidateIf((o: QuoteRequestDto) => !o.rentalOrderId) @IsString() @MaxLength(40) pickupAt?: string;
  @ApiProperty({ description: 'ISO 8601 có múi giờ' }) @IsString() @MaxLength(40) returnAt!: string;
}

export class ExtendOrderDto {
  @ApiProperty({ description: 'Giờ trả mới, ISO 8601 có múi giờ' }) @IsString() @MaxLength(40) returnAt!: string;
}

export class ExtensionQuoteView {
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() currentReturnAt!: string;
  @ApiProperty() newReturnAt!: string;
  @ApiProperty() extraDays!: number;
  @ApiProperty() extraHours!: number;
  @ApiProperty() dailyRate!: number;
  @ApiProperty() hourlyRate!: number;
  @ApiProperty() extensionAmount!: number;
  @ApiProperty() newRentalAmount!: number;
}

export class ReservationView extends ReservationAccepted {
  @ApiPropertyOptional() newReturnAt?: string;
  @ApiPropertyOptional() extensionAmount?: number;
  @ApiPropertyOptional({ type: String, nullable: true }) maxReturnAt?: string | null;
  @ApiPropertyOptional() rentalOrderId?: string;
  @ApiPropertyOptional() orderStatus?: string;
  @ApiPropertyOptional({ enum: ['NO_VEHICLE_AVAILABLE', 'SCHEDULE_CONFLICT', 'INVALID_TRANSITION', 'SYSTEM_ERROR', 'ORDER_NOT_EXTENDABLE', 'VEHICLE_DOCUMENT_EXPIRES'] }) reason?: string;
  @ApiPropertyOptional({ type: [ModelSuggestion] }) suggestions?: ModelSuggestion[];
}
