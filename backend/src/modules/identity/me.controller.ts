import { Body, Controller, Get, Headers, HttpCode, Patch, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiConflict } from '../../platform/api-conflict';
import { Scope, SessionFamily } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { Idempotent } from '../../platform/idempotency';
import { etagOf } from '../../platform/occ';
import { ChangePasswordDto, MeView, UpdateMeDto } from './dto';
import { MeService } from './me.service';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  @ApiOkResponse({ type: MeView, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<MeView> {
    const { view, version } = await this.me.get(scope);
    res.setHeader('ETag', etagOf(version));
    return view;
  }

  @ApiConflict('ACCOUNT_ALREADY_EXISTS')
  @Patch() @Idempotent()
  @ApiHeader({ name: 'If-Match', required: true })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: MeView, headers: { ETag: { schema: { type: 'string' } } } })
  async update(@Body() dto: UpdateMeDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @SessionFamily() family: string, @Res({ passthrough: true }) res: Response): Promise<MeView> {
    const { view, version } = await this.me.update(scope, family, dto, ifMatch);
    res.setHeader('ETag', etagOf(version));
    return view;
  }

  @Post('password') @HttpCode(204)
  async changePassword(@Body() dto: ChangePasswordDto, @Scope() scope: AccessScope, @SessionFamily() family: string): Promise<void> {
    await this.me.changePassword(scope, family, dto);
  }
}
