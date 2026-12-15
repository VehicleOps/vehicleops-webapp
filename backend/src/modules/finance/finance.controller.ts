import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { etagOf } from '../../platform/occ';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { Idempotent } from '../../platform/idempotency';
import { CashPaymentDto, CashPaymentView, CreateShiftDto, CurrentShiftView, OpenShiftDto, DepositDetailView, RefundList, ShiftList, ShiftView } from './finance.dto';
import { DepositListQuery, DepositPage, DepositRecord, RemindDebtDto } from './deposits.dto';
import { DepositsService } from './deposits.service';
import { PaymentsService } from './payments.service';
import { ShiftsService } from './shifts.service';

@ApiTags('shifts')
@ApiBearerAuth()
@Controller('shifts')
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  @Get() @Roles('NVVH', 'ROM') @ApiOkResponse({ type: ShiftList })
  list(@Scope() scope: AccessScope) {
    return this.shifts.list(scope);
  }

  @Get('current') @Roles('NVVH') @ApiOkResponse({ type: CurrentShiftView })
  current(@Scope() scope: AccessScope) {
    return this.shifts.viewCurrent(scope);
  }

  @Post(':id/open') @Roles('NVVH') @Idempotent({ required: true }) @ApiHeader({ name: 'Idempotency-Key', required: true }) @ApiCreatedResponse({ type: CurrentShiftView })
  open(@Param('id', ParseUUIDPipe) id: string, @Body() dto: OpenShiftDto, @Scope() scope: AccessScope) {
    return this.shifts.open(scope, id, dto.openingBalance);
  }

  @Post() @Roles('ROM') @ApiCreatedResponse({ type: ShiftView })
  create(@Body() dto: CreateShiftDto, @Scope() scope: AccessScope) {
    return this.shifts.create(scope, dto);
  }
}

@ApiTags('payments')
@ApiBearerAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @ApiConflict('INVALID_TRANSITION')
  @Post('payments/cash') @Roles('NVVH') @Idempotent({ required: true }) @ApiHeader({ name: 'Idempotency-Key', required: true }) @ApiCreatedResponse({ type: CashPaymentView })
  cash(@Body() dto: CashPaymentDto, @Scope() scope: AccessScope) {
    const handlers = { DEPOSIT: 'collectDeposit', RENTAL: 'collectRental', CHARGE: 'collectCharge', DEBT: 'collectDebt', DEPOSIT_REFUND: 'payRefund', RENTAL_REFUND: 'payRentalRefund' } as const;
    return this.payments[handlers[dto.purpose]](scope, dto);
  }

  @Get('rental-orders/:id/deposit') @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC') @ApiOkResponse({ type: DepositDetailView })
  deposit(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope) {
    return this.payments.deposit(scope, id);
  }

  @Get('refunds') @Roles('NVVH', 'ROM', 'GIAM_DOC') @ApiQuery({ name: 'rentalOrderId', required: false }) @ApiOkResponse({ type: RefundList })
  refunds(@Scope() scope: AccessScope, @Query('rentalOrderId', new ParseUUIDPipe({ optional: true })) rentalOrderId?: string) {
    return this.payments.refunds(scope, rentalOrderId);
  }
}

@ApiTags('deposits')
@ApiBearerAuth()
@Roles('ROM', 'GIAM_DOC')
@Controller('deposits')
export class DepositsController {
  constructor(private readonly deposits: DepositsService) {}

  @Get() @ApiOkResponse({ type: DepositPage })
  list(@Query() query: DepositListQuery, @Scope() scope: AccessScope) {
    return this.deposits.list(scope, query);
  }

  @Get(':id') @ApiOkResponse({ type: DepositRecord, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    const view = await this.deposits.get(scope, id);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }

  @Post(':id/reminders') @Roles('ROM') @ApiHeader({ name: 'If-Match', required: true }) @ApiConflict('INVALID_TRANSITION') @ApiCreatedResponse({ type: DepositRecord })
  async remind(@Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Body() dto: RemindDebtDto, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response) {
    const view = await this.deposits.remind(scope, id, ifMatch, dto.note);
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }
}
