import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { etagOf } from '../../platform/occ';
import {
  AssignMaintenanceDto, CancelMaintenanceDto, CompleteMaintenanceDto, CreateMaintenanceDto, DecideMaintenanceDto,
  ListMaintenanceQuery, MaintenanceDecisionResult, MaintenancePage, MaintenanceView, SendToGarageDto,
} from './maintenance.dto';
import { MaintenanceService } from './maintenance.service';

const IF_MATCH = ApiHeader({ name: 'If-Match', required: true });
const ETAG = { ETag: { schema: { type: 'string' } } };

const withEtag = (res: Response, view: MaintenanceView): MaintenanceView => {
  res.setHeader('ETag', etagOf(view.version));
  return view;
};

@ApiTags('maintenance')
@ApiBearerAuth()
@Controller('maintenance-orders')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Get() @Roles('NVVH', 'ROM') @ApiOkResponse({ type: MaintenancePage })
  list(@Scope() scope: AccessScope, @Query() query: ListMaintenanceQuery) {
    return this.maintenance.list(scope, query);
  }

  @Get(':id') @Roles('NVVH', 'ROM') @ApiOkResponse({ type: MaintenanceView, headers: ETAG })
  async detail(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.maintenance.detail(scope, id));
  }

  @Post() @Roles('ROM') @ApiConflict('INVALID_TRANSITION', 'MAINTENANCE_ALREADY_OPEN', 'SCHEDULE_CONFLICT') @ApiCreatedResponse({ type: MaintenanceView, headers: ETAG })
  async create(@Scope() scope: AccessScope, @Body() dto: CreateMaintenanceDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.maintenance.create(scope, dto);
    res.setHeader('Location', `/api/v1/maintenance-orders/${view.id}`);
    return withEtag(res, view);
  }

  @Post(':id/assign') @HttpCode(200) @Roles('ROM') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: MaintenanceView, headers: ETAG })
  async assign(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: AssignMaintenanceDto, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.maintenance.assign(scope, id, ifMatch, dto));
  }

  @Post(':id/start') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: MaintenanceView, headers: ETAG })
  async start(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.maintenance.start(scope, id, ifMatch));
  }

  @Post(':id/send-to-garage') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: MaintenanceView, headers: ETAG })
  async garage(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: SendToGarageDto, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.maintenance.sendToGarage(scope, id, ifMatch, dto));
  }

  @Post(':id/complete') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: MaintenanceView, headers: ETAG })
  async complete(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: CompleteMaintenanceDto, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.maintenance.complete(scope, id, ifMatch, dto));
  }

  @Post(':id/cancel') @HttpCode(200) @Roles('ROM') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: MaintenanceView, headers: ETAG })
  async cancel(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: CancelMaintenanceDto, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.maintenance.cancel(scope, id, ifMatch, dto));
  }

  @Post(':id/decision') @HttpCode(200) @Roles('ROM') @IF_MATCH @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: MaintenanceDecisionResult, headers: ETAG })
  async decide(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: DecideMaintenanceDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.maintenance.decide(scope, id, ifMatch, dto);
    withEtag(res, result.maintenanceOrder);
    return result;
  }
}
