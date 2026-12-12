import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiConflict } from '../../platform/api-conflict';
import { Public, Roles } from '../../platform/access/decorators';
import { CreateModelDto, ListModelsQuery, UpdateModelDto, VehicleModelList, VehicleModelView } from './models.dto';
import { ModelsService } from './models.service';
import { CreatePriceListDto, PriceListPage, PriceListViewDto } from './prices.dto';
import { PricesService } from './prices.service';

@ApiTags('vehicle-models')
@Controller('vehicle-models')
export class ModelsController {
  constructor(private readonly models: ModelsService) {}

  @Public() @Get() @ApiOkResponse({ type: VehicleModelList })
  list(@Query() query: ListModelsQuery) {
    return this.models.list(query);
  }

  @Public() @Get(':id') @ApiOkResponse({ type: VehicleModelView, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const view = await this.models.get(id);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @ApiConflict('MODEL_ALREADY_EXISTS')
  @Post() @Roles('ROM') @ApiBearerAuth() @ApiCreatedResponse({ type: VehicleModelView })
  async create(@Body() dto: CreateModelDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.models.create(dto);
    res.setHeader('ETag', view.etag).setHeader('Location', `/api/v1/vehicle-models/${view.id}`);
    return view;
  }

  @ApiConflict('MODEL_ALREADY_EXISTS')
  @Patch(':id') @Roles('ROM') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: VehicleModelView })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateModelDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.models.update(id, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }
}

@ApiTags('price-lists')
@Controller('price-lists')
export class PricesController {
  constructor(private readonly prices: PricesService) {}

  @Public() @Get() @ApiOkResponse({ type: PriceListPage })
  list() {
    return this.prices.list();
  }

  @ApiConflict('SCHEDULE_CONFLICT')
  @Post() @Roles('ROM') @ApiBearerAuth() @ApiCreatedResponse({ type: PriceListViewDto })
  create(@Body() dto: CreatePriceListDto) {
    return this.prices.create(dto);
  }
}
