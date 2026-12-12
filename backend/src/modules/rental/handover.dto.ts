import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsUUID } from 'class-validator';
import { Difference } from '../inspection/inspection.dto';

export class ConfirmInspectionDto {
  @ApiProperty() @Equals(true) customerAcknowledged!: boolean;
  @ApiProperty() @IsUUID() customerSignatureFileId!: string;
}

export class StateRef {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() etag!: string;
}

export class SettledDepositView {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() debtAmount!: number;
  @ApiProperty() holdbackAmount!: number;
  @ApiProperty() refundAmount!: number;
}

export class HandoverResult {
  @ApiProperty({ type: StateRef }) inspection!: StateRef;
  @ApiPropertyOptional({ type: StateRef, description: 'Chỉ khi bàn giao' }) vehicle?: StateRef;
  @ApiProperty({ type: StateRef }) rentalOrder!: StateRef;
  @ApiPropertyOptional({ type: SettledDepositView, description: 'Chỉ khi nhận lại' }) deposit?: SettledDepositView;
  @ApiPropertyOptional({ type: [String] }) incidentIds?: string[];
  @ApiPropertyOptional({ type: [Difference] }) differences?: Difference[];
}
