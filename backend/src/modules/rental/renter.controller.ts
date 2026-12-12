import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { CreateCustomerDto, CustomerPage, CustomerQuery, CustomerView, HandoverReadinessView, IdentityDocumentDto, IdentityDocumentView } from './renter.dto';
import { RenterService } from './renter.service';

@ApiTags('customer-accounts')
@ApiBearerAuth()
@Controller('customer-accounts')
export class CustomerAccountsController {
  constructor(private readonly renters: RenterService) {}

  @Get() @Roles('NVVH', 'IT_ADMIN') @ApiOkResponse({ type: CustomerPage })
  search(@Query() query: CustomerQuery, @Scope() scope: AccessScope) {
    return this.renters.search(scope, query);
  }

  @ApiConflict('ACCOUNT_ALREADY_EXISTS')
  @Post() @Roles('NVVH') @ApiCreatedResponse({ type: CustomerView })
  async create(@Body() dto: CreateCustomerDto, @Res({ passthrough: true }) res: Response): Promise<CustomerView> {
    const created = await this.renters.create(dto);
    res.setHeader('Location', `/api/v1/customer-accounts/${created.id}`);
    return created;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/identity-documents') @Roles('NVVH') @ApiCreatedResponse({ type: IdentityDocumentView })
  addDocument(@Param('id', ParseUUIDPipe) id: string, @Body() dto: IdentityDocumentDto, @Scope() scope: AccessScope) {
    return this.renters.addDocument(scope, id, dto);
  }
}

@ApiTags('rental-orders')
@ApiBearerAuth()
@Controller('rental-orders')
export class HandoverReadinessController {
  constructor(private readonly renters: RenterService) {}

  @Get(':id/handover-readiness') @Roles('NVVH') @ApiOkResponse({ type: HandoverReadinessView })
  readiness(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope) {
    return this.renters.readiness(scope, id);
  }
}
