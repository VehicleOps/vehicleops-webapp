import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { etagOf } from '../../platform/occ';
import { ConfirmReadinessDto, MaintenanceReasonDto, OutOfServiceDto, ReadinessPreview, ReadinessResult, VehicleRef } from './readiness.dto';
import { ReadinessService } from './readiness.service';

const IF_MATCH = ApiHeader({ name: 'If-Match', required: true });

@ApiTags('vehicles')
@ApiBearerAuth()
@Controller('vehicles')
export class ReadinessController {
  constructor(private readonly readiness: ReadinessService) {}

  @Get(':id/readiness-checks') @Roles('NVVH') @ApiOkResponse({ type: ReadinessPreview })
  preview(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope) {
    return this.readiness.preview(scope, id);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/readiness-checks') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiOkResponse({ type: ReadinessResult })
  async confirm(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmReadinessDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<ReadinessResult> {
    const result = await this.readiness.confirm(scope, id, ifMatch, dto);
    res.setHeader('ETag', result.vehicle.etag);
    return result;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/send-to-cleaning') @HttpCode(200) @Roles('NVVH') @IF_MATCH @ApiOkResponse({ type: VehicleRef })
  async clean(@Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<VehicleRef> {
    return this.ref(res, await this.readiness.sendToCleaning(scope, id, ifMatch));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/send-to-maintenance') @HttpCode(200) @Roles('NVVH', 'ROM') @IF_MATCH @ApiOkResponse({ type: VehicleRef })
  async repair(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MaintenanceReasonDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    const { vehicle, maintenanceOrderId } = await this.readiness.sendToMaintenance(scope, id, ifMatch, dto.reason);
    return { ...this.ref(res, vehicle), maintenanceOrderId };
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/out-of-service') @HttpCode(200) @Roles('NVVH', 'ROM') @IF_MATCH @ApiOkResponse({ type: VehicleRef })
  async suspend(@Param('id', ParseUUIDPipe) id: string, @Body() dto: OutOfServiceDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<VehicleRef> {
    return this.ref(res, await this.readiness.outOfService(scope, id, ifMatch, dto));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/recover') @HttpCode(200) @Roles('ROM') @IF_MATCH @ApiOkResponse({ type: VehicleRef })
  async recover(@Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<VehicleRef> {
    return this.ref(res, await this.readiness.recover(scope, id, ifMatch));
  }

  private ref(res: Response, v: { id: string; status: string; version: number }): VehicleRef {
    res.setHeader('ETag', etagOf(v.version));
    return { id: v.id, status: v.status, etag: etagOf(v.version) };
  }
}
