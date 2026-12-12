import { Body, type CanActivate, Controller, type ExecutionContext, Headers, HttpCode, Injectable, Param, ParseUUIDPipe, Post, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { isUUID } from 'class-validator';
import { type AuthedRequest, Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { Idempotent } from '../../platform/idempotency';
import { DepositRecord, WriteOffDto } from '../finance/deposits.dto';
import { DepositsService } from '../finance/deposits.service';
import { FilesService } from '../files/files.service';
import { ConfirmInspectionDto, HandoverResult } from './handover.dto';
import { HandoverService } from './handover.service';
import { ManagerDecisionResult, ManagerNoteDto, ReturnVehicleDto } from './return.dto';
import { ReturnService } from './return.service';
import { OrderView } from './orders.dto';
import { OrdersService } from './orders.service';
import { etagOf } from '../../platform/occ';
import type { Response } from 'express';

// Đọc tệp chữ ký ở guard vì guard chạy trước giao dịch idempotency bao quanh lệnh: kho tệp không được gọi trong giao dịch.
@Injectable()
export class SignatureUploadedGuard implements CanActivate {
  constructor(private readonly files: FilesService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const fileId = (req.body as { customerSignatureFileId?: unknown } | undefined)?.customerSignatureFileId;
    if (typeof fileId === 'string' && isUUID(fileId)) await this.files.verifyOwned(req.scope.accountId, fileId);
    return true;
  }
}

@ApiTags('inspections')
@ApiBearerAuth()
@Controller('inspections')
export class HandoverController {
  constructor(private readonly handover: HandoverService, private readonly returns: ReturnService) {}

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/confirm') @HttpCode(200) @Roles('NVVH') @UseGuards(SignatureUploadedGuard) @Idempotent({ required: true })
  @ApiHeader({ name: 'If-Match', required: true }) @ApiHeader({ name: 'Idempotency-Key', required: true }) @ApiOkResponse({ type: HandoverResult })
  confirm(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmInspectionDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope) {
    return this.handover.confirm(scope, id, ifMatch, dto.customerSignatureFileId);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/confirm-with-objection') @HttpCode(200) @Roles('ROM') @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: ManagerDecisionResult })
  confirmWithObjection(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ManagerNoteDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope) {
    return this.returns.decide(scope, id, ifMatch, dto.note, 'CONFIRM_WITH_OBJECTION');
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/request-revision') @HttpCode(200) @Roles('ROM') @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: ManagerDecisionResult })
  requestRevision(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ManagerNoteDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope) {
    return this.returns.decide(scope, id, ifMatch, dto.note, 'REQUEST_REVISION');
  }
}

@ApiTags('rental-orders')
@ApiBearerAuth()
@Controller('rental-orders')
export class ReturnController {
  constructor(private readonly returns: ReturnService, private readonly orders: OrdersService) {}

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/return') @HttpCode(200) @Roles('NVVH') @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: OrderView })
  async receive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReturnVehicleDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<OrderView> {
    await this.returns.receive(scope, id, ifMatch, dto);
    const view = await this.orders.get(scope, id);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }
}

@ApiTags('deposits')
@ApiBearerAuth()
@Controller('deposits')
export class WriteOffController {
  constructor(private readonly returns: ReturnService, private readonly deposits: DepositsService) {}

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/write-off') @HttpCode(200) @Roles('ROM') @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: DepositRecord })
  async writeOff(@Param('id', ParseUUIDPipe) id: string, @Body() dto: WriteOffDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<DepositRecord> {
    await this.returns.writeOff(scope, id, ifMatch, dto.reason);
    const view = await this.deposits.get(scope, id);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }
}
