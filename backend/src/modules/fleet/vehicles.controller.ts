import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiConflict } from '../../platform/api-conflict';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { AddDocumentDto, CreateVehicleDto, ListVehiclesQuery, ReadingsDto, ScheduleQuery, UpdateVehicleDto, VehicleDocumentView, VehiclePage, VehicleSchedule, VehicleView } from './vehicles.dto';
import { VehiclesService } from './vehicles.service';

const IF_MATCH = ApiHeader({ name: 'If-Match', required: true });

@ApiTags('vehicles')
@ApiBearerAuth()
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get() @Roles('NVVH', 'ROM', 'GIAM_DOC') @ApiOkResponse({ type: VehiclePage })
  list(@Scope() scope: AccessScope, @Query() query: ListVehiclesQuery) {
    return this.vehicles.list(scope, query);
  }

  @ApiConflict('PLATE_ALREADY_EXISTS', 'VIN_ALREADY_EXISTS')
  @Post() @Roles('ROM') @ApiCreatedResponse({ type: VehicleView })
  async create(@Scope() scope: AccessScope, @Body() dto: CreateVehicleDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.vehicles.create(scope, dto);
    res.setHeader('ETag', view.etag).setHeader('Location', `/api/v1/vehicles/${view.id}`);
    return view;
  }

  @Get('schedule') @Roles('ROM') @ApiOkResponse({ type: VehicleSchedule })
  schedule(@Scope() scope: AccessScope, @Query() query: ScheduleQuery) {
    return this.vehicles.schedule(scope, query);
  }

  @Get(':id') @Roles('NVVH', 'ROM', 'GIAM_DOC') @ApiOkResponse({ type: VehicleView, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const view = await this.vehicles.get(scope, id);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @ApiConflict('PLATE_ALREADY_EXISTS', 'VIN_ALREADY_EXISTS', 'INVALID_TRANSITION')
  @Patch(':id') @Roles('ROM') @IF_MATCH @ApiOkResponse({ type: VehicleView })
  async update(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateVehicleDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.vehicles.update(scope, id, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @Patch(':id/readings') @Roles('NVVH') @IF_MATCH @ApiOkResponse({ type: VehicleView })
  async readings(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReadingsDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.vehicles.recordReadings(scope, id, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @Get(':id/documents') @Roles('NVVH', 'ROM', 'GIAM_DOC') @ApiOkResponse({ type: [VehicleDocumentView] })
  documents(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.documents(scope, id);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/documents') @Roles('ROM') @ApiCreatedResponse({ type: VehicleDocumentView })
  addDocument(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddDocumentDto) {
    return this.vehicles.addDocument(scope, id, dto);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/activate') @HttpCode(200) @Roles('ROM') @IF_MATCH @ApiOkResponse({ type: VehicleView })
  async activate(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.vehicles.activate(scope, id, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/restore') @HttpCode(200) @Roles('ROM') @IF_MATCH @ApiOkResponse({ type: VehicleView })
  async restore(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.vehicles.restore(scope, id, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/retire') @HttpCode(200) @Roles('ROM') @IF_MATCH @ApiOkResponse({ type: VehicleView })
  async retire(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.vehicles.retire(scope, id, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }
}
