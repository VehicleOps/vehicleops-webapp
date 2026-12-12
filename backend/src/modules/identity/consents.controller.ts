import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsNotEmpty, IsString, MaxLength, ValidateNested } from 'class-validator';
import { ApiConflict } from '../../platform/api-conflict';
import { Audience, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { type ConsentView, ConsentsService } from './consents.service';

class ConsentDto implements ConsentView {
  @ApiProperty() purpose!: string;
  @ApiProperty() title!: string;
  @ApiProperty() required!: boolean;
  @ApiProperty() accepted!: boolean;
  @ApiProperty({ nullable: true, type: String }) acceptedAt!: string | null;
  @ApiProperty({ nullable: true, type: String }) withdrawnAt!: string | null;
  @ApiProperty({ nullable: true, type: Number }) versionNo!: number | null;
  @ApiProperty() currentVersionNo!: number;
  @ApiProperty() needsReaccept!: boolean;
}

class ConsentList {
  @ApiProperty({ type: [ConsentDto] }) items!: ConsentDto[];
  @ApiProperty() meta!: { requiresAction: boolean };
}

class GrantedList {
  @ApiProperty({ type: [ConsentDto] }) items!: ConsentDto[];
}

class ConsentItem {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(50) purpose!: string;
  @ApiProperty() @IsInt() versionNo!: number;
}

class GrantDto {
  @ApiProperty({ type: [ConsentItem] }) @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => ConsentItem) items!: ConsentItem[];
}

@ApiTags('consents')
@ApiBearerAuth()
@Audience('customer')
@Controller('me/consents')
export class ConsentsController {
  constructor(private readonly consents: ConsentsService) {}

  @Get() @ApiOkResponse({ type: ConsentList })
  list(@Scope() scope: AccessScope) {
    return this.consents.list(scope.accountId);
  }

  @Post() @HttpCode(200) @ApiOkResponse({ type: GrantedList })
  grant(@Scope() scope: AccessScope, @Body() dto: GrantDto) {
    return this.consents.grant(scope.accountId, dto.items);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':purpose/withdraw') @HttpCode(200) @ApiOkResponse({ type: ConsentDto })
  withdraw(@Scope() scope: AccessScope, @Param('purpose') purpose: string) {
    return this.consents.withdraw(scope.accountId, purpose);
  }
}
