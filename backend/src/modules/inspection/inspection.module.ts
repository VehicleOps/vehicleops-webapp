import { Body, Controller, Get, Headers, HttpCode, Module, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtraModels, ApiHeader, ApiOkResponse, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { Idempotent } from '../../platform/idempotency';
import { etagOf } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { FilesModule } from '../files/files.module';
import { IncidentModule } from '../incident/incident.module';
import { DiffView, GROUPS, type Group, InspectionView, OpenInspectionDto, ReasonDto, SectionDto, SectionView } from './inspection.dto';
import { InspectionService } from './inspection.service';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { PolicyModule } from '../policy/policy.module';
import { ReadinessController } from './readiness.controller';
import { ReadinessService } from './readiness.service';

const IF_MATCH = ApiHeader({ name: 'If-Match', required: true });
const KEY = ApiHeader({ name: 'Idempotency-Key', required: true });
const ETAG = { ETag: { schema: { type: 'string' } } };
const groupPipe = new ParseEnumPipe(Object.fromEntries(GROUPS.map((g) => [g, g])), { exceptionFactory: () => problems.validation([{ field: 'group', code: 'INVALID_VALUE' }]) });

const withEtag = (res: Response, view: InspectionView): InspectionView => {
  res.setHeader('ETag', etagOf(view.version));
  return view;
};

// SectionView chỉ được tham chiếu trong `sections` nên phải khai báo thêm.
@ApiTags('inspections')
@ApiBearerAuth()
@ApiExtraModels(SectionView)
@Controller('inspections')
export class InspectionsController {
  constructor(private readonly inspections: InspectionService) {}

  @Get(':id') @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiOkResponse({ type: InspectionView, headers: ETAG })
  async get(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.inspections.get(scope, id));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Get(':id/diff') @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiOkResponse({ type: DiffView })
  diff(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope) {
    return this.inspections.diff(scope, id);
  }

  @ApiConflict('INVALID_TRANSITION', 'INSPECTION_ALREADY_EXISTS')
  @Put(':id') @Roles('NVVH') @Idempotent({ required: true }) @KEY @ApiOkResponse({ type: InspectionView }) @ApiCreatedResponse({ type: InspectionView })
  async open(@Param('id', ParseUUIDPipe) id: string, @Body() dto: OpenInspectionDto, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    const { created, view } = await this.inspections.open(scope, id, dto);
    res.status(created ? 201 : 200);
    return withEtag(res, view);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Put(':id/sections/:group') @Roles('NVVH') @Idempotent({ required: true }) @KEY @ApiParam({ name: 'group', enum: GROUPS }) @ApiOkResponse({ type: InspectionView })
  async section(@Param('id', ParseUUIDPipe) id: string, @Param('group', groupPipe) group: Group, @Body() dto: SectionDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.inspections.writeSection(scope, id, group, dto, ifMatch));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/submit') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiOkResponse({ type: InspectionView })
  async submit(@Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.inspections.submit(scope, id, ifMatch));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/dispute') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiOkResponse({ type: InspectionView })
  async dispute(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.inspections.dispute(scope, id, ifMatch, dto.reason));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/escalate') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiOkResponse({ type: InspectionView })
  async escalate(@Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.inspections.escalate(scope, id, ifMatch));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/void') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiOkResponse({ type: InspectionView })
  async void(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    return withEtag(res, await this.inspections.void(scope, id, ifMatch, dto.reason));
  }
}

@Module({ imports: [FilesModule, IncidentModule, MaintenanceModule, PolicyModule], controllers: [InspectionsController, ReadinessController], providers: [InspectionService, ReadinessService], exports: [InspectionService, ReadinessService] })
export class InspectionModule {}
