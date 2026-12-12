import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsString, IsUUID, Min, ValidateNested } from 'class-validator';

export class PriceItemDto {
  @ApiProperty() @IsUUID() vehicleModelId!: string;
  @ApiProperty() @IsInt() @Min(1) dailyRate!: number;
  @ApiProperty() @IsInt() @Min(1) hourlyRate!: number;
  @ApiProperty() @IsInt() @Min(1) depositAmount!: number;
}

export class CreatePriceListDto {
  @ApiProperty({ description: 'YYYY-MM-DD theo giờ Việt Nam, không ở quá khứ' }) @IsString() effectiveFrom!: string;
  @ApiProperty({ type: [PriceItemDto] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => PriceItemDto) items!: PriceItemDto[];
}

export class PriceItemView {
  @ApiProperty() vehicleModelId!: string;
  @ApiProperty() dailyRate!: number;
  @ApiProperty() hourlyRate!: number;
  @ApiProperty() depositAmount!: number;
}

export class PriceListViewDto {
  @ApiProperty({ description: 'Thời điểm hiệu lực (ISO 8601) làm mã nhóm dòng giá' }) id!: string;
  @ApiProperty({ enum: ['CURRENT', 'SCHEDULED', 'SUPERSEDED'] }) status!: string;
  @ApiProperty({ description: 'Ngày hiệu lực YYYY-MM-DD theo giờ Việt Nam' }) effectiveFrom!: string;
  @ApiProperty({ description: 'Bảng giá không sửa tại chỗ (đặt giá mới thay vì sửa), nên luôn là 1' }) version!: number;
  @ApiProperty({ type: [PriceItemView] }) items!: PriceItemView[];
}

export class PriceListPage {
  @ApiProperty({ type: [PriceListViewDto] }) items!: PriceListViewDto[];
  @ApiProperty() meta!: { total: number };
}
