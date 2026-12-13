import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { etagOf } from '../../platform/occ';
import { CreateHandoverDto, HandoverPage, HandoverView, ListHandoversQuery, ReportDiscrepanciesDto, ResolveHandoverDto, UpdateHandoverDto } from './handovers.dto';
import { HandoversService } from './handovers.service';

const IF_MATCH = ApiHeader({ name: 'If-Match', required: true });
const OK = ApiOkResponse({ type: HandoverView, headers: { ETag: { schema: { type: 'string' } } } });

const withEtag = (res: Response, view: HandoverView): HandoverView => {
  res.setHeader('ETag', etagOf(view.version));
  return view;
};

@ApiTags('shift-handovers')
@ApiBearerAuth()
@Controller('shift-handovers')
export class HandoversController {
  constructor(private readonly handovers: HandoversService) {}

  @Get() @Roles('NVVH', 'ROM') @ApiOkResponse({ type: HandoverPage })
  list(@Scope() scope: AccessScope, @Query() query: ListHandoversQuery) {
    return this.handovers.list(scope, query);
  }

  @Get(':id') @Roles('NVVH', 'ROM') @OK
  async detail(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.handovers.detail(scope, id));
  }

  @Post() @Roles('NVVH') @ApiCreatedResponse({ type: HandoverView })
  async create(@Scope() scope: AccessScope, @Body() dto: CreateHandoverDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.handovers.create(scope, dto);
    res.setHeader('Location', `/api/v1/shift-handovers/${view.id}`);
    return withEtag(res, view);
  }

  @Patch(':id') @Roles('NVVH') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @OK
  async update(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: UpdateHandoverDto, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.handovers.update(scope, id, ifMatch, dto));
  }

  @Post(':id/submit') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @OK
  async submit(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.handovers.submit(scope, id, ifMatch));
  }

  @Post(':id/acknowledge') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @OK
  async acknowledge(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.handovers.acknowledge(scope, id, ifMatch));
  }

  @Post(':id/discrepancies') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @OK
  async discrepancies(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: ReportDiscrepanciesDto, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.handovers.report(scope, id, ifMatch, dto));
  }

  @Post(':id/resolve') @HttpCode(200) @Roles('ROM') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @OK
  async resolve(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: ResolveHandoverDto, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.handovers.resolve(scope, id, ifMatch, dto));
  }
}
