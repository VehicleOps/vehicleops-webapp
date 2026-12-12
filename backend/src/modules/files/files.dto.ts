import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import { UPLOAD_PURPOSES, CONTENT_TYPES, MAX_UPLOAD_BYTES } from './files.rules';

export class CreateUploadDto {
  @ApiProperty({ enum: UPLOAD_PURPOSES }) @IsIn(UPLOAD_PURPOSES) purpose!: (typeof UPLOAD_PURPOSES)[number];
  @ApiProperty({ enum: CONTENT_TYPES }) @IsIn(CONTENT_TYPES) contentType!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(MAX_UPLOAD_BYTES) sizeBytes!: number;
}

export class UploadTicket {
  @ApiProperty() fileId!: string;
  @ApiProperty() uploadUrl!: string;
  @ApiProperty() method!: string;
  @ApiProperty() headers!: Record<string, string>;
  @ApiProperty() expiresAt!: string;
}

export class FileView {
  @ApiProperty() fileId!: string;
  @ApiProperty() purpose!: string;
  @ApiProperty() contentType!: string;
  @ApiProperty() downloadUrl!: string;
  @ApiProperty() expiresAt!: string;
}
