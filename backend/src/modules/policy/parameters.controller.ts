import { Body, Controller, Get, Headers, Param, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsString } from 'class-validator';
import type { Response } from 'express';
import { MaybeScope, OptionalAuth, Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ParametersService, type ParameterView } from './parameters.service';

class ParameterDto implements ParameterView {
  @ApiProperty() key!: string;
  @ApiProperty({ enum: ['BUSINESS', 'AI'] }) group!: string;
  @ApiProperty() value!: number;
  @ApiProperty() unit!: string;
  @ApiProperty() min!: number;
  @ApiProperty() max!: number;
  @ApiProperty({ enum: ['NUMBER', 'BOOLEAN'] }) valueType!: 'NUMBER' | 'BOOLEAN';
  @ApiProperty() customerVisible!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({ nullable: true, type: String }) effectiveFrom!: string | null;
  @ApiProperty() etag!: string;
}

class ListQuery {
  @ApiPropertyOptional({ enum: ['BUSINESS', 'AI'] }) @IsOptional() @IsString() @IsIn(['BUSINESS', 'AI', 'business', 'ai']) group?: string;
}

class SetParameterDto {
  @ApiProperty() @IsNumber() value!: number;
  @ApiPropertyOptional({ description: 'YYYY-MM-DD theo giờ Việt Nam; bỏ trống thì có hiệu lực ngay' }) @IsOptional() @IsString() effectiveFrom?: string;
}

const isCustomerSide = (scope: AccessScope | undefined): boolean => !scope || scope.audience === 'customer';

@ApiTags('policy-parameters')
@Controller('policy-parameters')
export class ParametersController {
  constructor(private readonly parameters: ParametersService) {}

  @Get() @OptionalAuth() @ApiOkResponse({ type: [ParameterDto] })
  list(@Query() query: ListQuery, @MaybeScope() scope: AccessScope | undefined) {
    return this.parameters.list({ ...(query.group && { group: query.group }), customerOnly: isCustomerSide(scope) });
  }

  @Get(':key') @OptionalAuth() @ApiOkResponse({ type: ParameterDto, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Param('key') key: string, @MaybeScope() scope: AccessScope | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.parameters.get(key, isCustomerSide(scope));
    res.setHeader('ETag', view.etag);
    return view;
  }

  // BR-P10: chỉ Giám đốc đổi tham số, kể cả khi tài khoản kiêm ROM mà đang dùng vai trò ROM.
  @Put(':key') @Roles('GIAM_DOC') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: ParameterDto })
  async set(@Scope() scope: AccessScope, @Param('key') key: string, @Body() dto: SetParameterDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.parameters.set(scope.accountId, key, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }
}
