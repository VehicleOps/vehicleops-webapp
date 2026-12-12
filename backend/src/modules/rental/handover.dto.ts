import { ApiProperty } from '@nestjs/swagger';
import { Equals, IsUUID } from 'class-validator';

export class ConfirmInspectionDto {
  @ApiProperty() @Equals(true) customerAcknowledged!: boolean;
  @ApiProperty() @IsUUID() customerSignatureFileId!: string;
}

export class StateRef {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() etag!: string;
}

export class HandoverResult {
  @ApiProperty({ type: StateRef }) inspection!: StateRef;
  @ApiProperty({ type: StateRef }) vehicle!: StateRef;
  @ApiProperty({ type: StateRef }) rentalOrder!: StateRef;
}
