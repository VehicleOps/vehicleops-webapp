import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtraModels, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { CreateReviewDto, Kpi, OperationsReport, OrderTimeline, ReportQuery, ReviewsReport, ReviewView, VehicleTimeline } from './records.dto';
import { RecordsService } from './records.service';

@ApiTags('records')
@ApiBearerAuth()
@ApiExtraModels(Kpi)
@Controller()
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Get('rental-orders/:id/timeline') @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiOkResponse({ type: OrderTimeline })
  orderTimeline(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string) {
    return this.records.orderTimeline(scope, id);
  }

  @Get('vehicles/:id/timeline') @Roles('NVVH', 'ROM') @ApiOkResponse({ type: VehicleTimeline })
  vehicleTimeline(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string) {
    return this.records.vehicleTimeline(scope, id);
  }

  @Post('rental-orders/:id/reviews') @Roles('CUSTOMER') @ApiConflict('ALREADY_REVIEWED') @ApiCreatedResponse({ type: ReviewView })
  review(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateReviewDto) {
    return this.records.review(scope, id, dto);
  }

  @Get('reports/operations') @Roles('ROM', 'GIAM_DOC') @ApiOkResponse({ type: OperationsReport })
  operations(@Scope() scope: AccessScope, @Query() query: ReportQuery) {
    return this.records.operations(scope, query);
  }

  @Get('reports/service-reviews') @Roles('ROM', 'GIAM_DOC') @ApiOkResponse({ type: ReviewsReport })
  serviceReviews(@Scope() scope: AccessScope, @Query() query: ReportQuery) {
    return this.records.serviceReviews(scope, query);
  }
}
