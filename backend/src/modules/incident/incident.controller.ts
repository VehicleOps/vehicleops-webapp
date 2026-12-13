import { Body, type CanActivate, Controller, type ExecutionContext, Get, Headers, HttpCode, Injectable, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { isUUID } from 'class-validator';
import type { Response } from 'express';
import { type AuthedRequest, Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { Idempotent } from '../../platform/idempotency';
import { etagOf } from '../../platform/occ';
import { FilesService } from '../files/files.service';
import { IncidentDecisionService } from './decision.service';
import { IncidentDisputeService } from './dispute.service';
import { DecideIncidentDto, DisputeIncidentDto, ResolveDisputeDto, IncidentPage, IncidentView, ListIncidentsQuery, MAX_PHOTOS, ProposalView, ReportIncidentDto, VerifyIncidentDto } from './incident.dto';
import { IncidentService } from './incident.service';

interface IncidentRequest extends AuthedRequest {
  photos: Map<string, string>;
}

// @Idempotent mở giao dịch trước khi gọi handler. Guard chỉ đọc các mã ảnh hợp lệ và có giới hạn.
@Injectable()
export class IncidentPhotosGuard implements CanActivate {
  constructor(private readonly files: FilesService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<IncidentRequest>();
    const ids = (req.body as { photoFileIds?: unknown } | undefined)?.photoFileIds;
    req.photos = Array.isArray(ids) && ids.length > 0 && ids.length <= MAX_PHOTOS && ids.every((id): id is string => typeof id === 'string' && isUUID(id))
      ? await this.files.prepareIncidentPhotos(req.scope.accountId, ids)
      : new Map();
    return true;
  }
}

@ApiTags('incidents')
@ApiBearerAuth()
@Controller('incidents')
export class IncidentController {
  constructor(private readonly incidents: IncidentService, private readonly decisions: IncidentDecisionService, private readonly disputes: IncidentDisputeService) {}

  @Post(':id/verify') @HttpCode(200) @Roles('NVVH') @UseGuards(IncidentPhotosGuard)
  @ApiHeader({ name: 'If-Match', required: true }) @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: IncidentView })
  async verify(@Req() req: IncidentRequest, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined,
    @Body() dto: VerifyIncidentDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.incidents.verify(req.scope, id, ifMatch, dto, req.photos);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }

  @Post(':id/decision') @HttpCode(200) @Roles('ROM')
  @ApiHeader({ name: 'If-Match', required: true }) @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: IncidentView })
  async decide(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined,
    @Body() dto: DecideIncidentDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.decisions.decide(scope, id, ifMatch, dto);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }

  @Post(':id/accept') @HttpCode(200) @Roles('CUSTOMER')
  @ApiHeader({ name: 'If-Match', required: true }) @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: IncidentView })
  async accept(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.disputes.accept(scope, id, ifMatch);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }

  @Post(':id/disputes') @Roles('CUSTOMER') @UseGuards(IncidentPhotosGuard)
  @ApiHeader({ name: 'If-Match', required: true }) @ApiConflict('INVALID_TRANSITION') @ApiCreatedResponse({ type: IncidentView })
  async dispute(@Req() req: IncidentRequest, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined,
    @Body() dto: DisputeIncidentDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.disputes.dispute(req.scope, id, ifMatch, dto, req.photos);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }

  @Post(':id/resolve') @HttpCode(200) @Roles('ROM')
  @ApiHeader({ name: 'If-Match', required: true }) @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: IncidentView })
  async resolve(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined,
    @Body() dto: ResolveDisputeDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.disputes.resolve(scope, id, ifMatch, dto);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }

  @Get(':id/proposal') @Roles('NVVH', 'ROM') @ApiOkResponse({ type: ProposalView })
  proposal(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string) {
    return this.incidents.proposal(scope, id);
  }

  @Post() @Roles('CUSTOMER', 'NVVH') @UseGuards(IncidentPhotosGuard)
  @Idempotent({ required: true }) @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiConflict('INCIDENT_ALREADY_EXISTS', 'INVALID_TRANSITION') @ApiCreatedResponse({ type: IncidentView })
  async report(@Req() req: IncidentRequest, @Body() dto: ReportIncidentDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.incidents.report(req.scope, dto, req.photos);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }

  @Get() @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiOkResponse({ type: IncidentPage })
  list(@Scope() scope: AccessScope, @Query() query: ListIncidentsQuery) {
    return this.incidents.list(scope, query);
  }

  @Get(':id') @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiOkResponse({ type: IncidentView })
  async detail(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const view = await this.incidents.detail(scope, id);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }
}
