import { Body, type CanActivate, Controller, type ExecutionContext, Headers, HttpCode, Injectable, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { isUUID } from 'class-validator';
import { type AuthedRequest, Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { Idempotent } from '../../platform/idempotency';
import { FilesService } from '../files/files.service';
import { ConfirmInspectionDto, HandoverResult } from './handover.dto';
import { HandoverService } from './handover.service';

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
  constructor(private readonly handover: HandoverService) {}

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/confirm') @HttpCode(200) @Roles('NVVH') @UseGuards(SignatureUploadedGuard) @Idempotent({ required: true })
  @ApiHeader({ name: 'If-Match', required: true }) @ApiHeader({ name: 'Idempotency-Key', required: true }) @ApiOkResponse({ type: HandoverResult })
  confirm(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmInspectionDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope) {
    return this.handover.confirm(scope, id, ifMatch, dto.customerSignatureFileId);
  }
}
