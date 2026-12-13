import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBearerAuth, ApiExtraModels, ApiHeader, ApiOkResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public, Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { Idempotent } from '../../platform/idempotency';
import { etagOf } from '../../platform/occ';
import { AvailabilityService } from './availability.service';
import { ContractService } from './contract.service';
import { OrderCommandsService } from './order-commands.service';
import { AcceptContractDto, ContractView, CancellationQuoteQuery, CancellationQuoteView, CancelOrderDto, ListOrdersQuery, OrderPage, OrderView, RejectOrderDto, RentalHistoryView, SwapOptions, VehicleSwapDto } from './orders.dto';
import { OrdersService } from './orders.service';
import { ExtensionService } from './extension.service';
import { QuoteService } from './quote.service';
import { ReservationService } from './reservation.service';
import { AvailabilityQuery, AvailabilityView, CreateOrderDto, ExtendOrderDto, ExtensionQuoteView, QuoteDto, QuoteRequestDto, QuoteView, ReservationAccepted, ReservationView } from './rental.dto';

@ApiTags('availability')
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Public() @Get() @ApiOkResponse({ type: AvailabilityView })
  search(@Query() query: AvailabilityQuery) {
    return this.availability.search(query);
  }
}

@ApiTags('rental-orders')
@Controller('rental-orders')
export class RentalOrdersController {
  constructor(
    private readonly quotes: QuoteService,
    private readonly extensions: ExtensionService,
    private readonly reservations: ReservationService,
    private readonly orders: OrdersService,
    private readonly commands: OrderCommandsService,
    private readonly contracts: ContractService,
  ) {}

  @Get(':id/contract') @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiBearerAuth() @ApiOkResponse({ type: ContractView })
  contract(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope) {
    return this.contracts.view(scope, id);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/contract/accept') @HttpCode(200) @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: OrderView })
  async acceptContract(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AcceptContractDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<OrderView> {
    await this.contracts.accept(scope, id, ifMatch, dto.termsVersion);
    return this.withEtag(res, await this.orders.get(scope, id));
  }

  @Get() @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC') @ApiBearerAuth() @ApiOkResponse({ type: OrderPage })
  list(@Query() query: ListOrdersQuery, @Scope() scope: AccessScope) {
    return this.orders.list(scope, query);
  }

  @Get(':id') @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC') @ApiBearerAuth() @ApiOkResponse({ type: OrderView, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<OrderView> {
    return this.withEtag(res, await this.orders.get(scope, id));
  }

  @Get(':id/cancellation-quote') @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiBearerAuth() @ApiOkResponse({ type: CancellationQuoteView })
  cancellationQuote(@Param('id', ParseUUIDPipe) id: string, @Query() query: CancellationQuoteQuery, @Scope() scope: AccessScope) {
    return this.commands.cancellationQuote(scope, id, query.cause);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/approve') @HttpCode(202) @Roles('ROM') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiAcceptedResponse({ type: ReservationAccepted })
  async approve(@Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<ReservationAccepted> {
    const accepted = await this.reservations.submitApproval(scope, id, ifMatch);
    res.setHeader('Location', `/api/v1/reservation-requests/${accepted.requestId}`).setHeader('Retry-After', '1');
    return accepted;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/reject') @HttpCode(200) @Roles('ROM') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: OrderView })
  async reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectOrderDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<OrderView> {
    await this.commands.reject(scope, id, ifMatch, dto.reason);
    return this.withEtag(res, await this.orders.get(scope, id));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/cancel') @HttpCode(200) @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: OrderView })
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelOrderDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<OrderView> {
    await this.commands.cancel(scope, id, ifMatch, dto);
    return this.withEtag(res, await this.orders.get(scope, id));
  }

  @ApiConflict('INVALID_TRANSITION')
  @Get(':id/vehicle-swap-options') @Roles('ROM') @ApiBearerAuth() @ApiOkResponse({ type: SwapOptions })
  swapOptions(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope) {
    return this.commands.swapOptions(scope, id);
  }

  @ApiConflict('INVALID_TRANSITION', 'NO_VEHICLE_AVAILABLE')
  @Post(':id/vehicle-swap') @HttpCode(200) @Roles('ROM') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: OrderView })
  async swap(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VehicleSwapDto, @Headers('if-match') ifMatch: string | undefined, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<OrderView> {
    await this.commands.swap(scope, id, ifMatch, dto);
    return this.withEtag(res, await this.orders.get(scope, id));
  }

  private withEtag(res: Response, view: OrderView): OrderView {
    res.setHeader('ETag', etagOf(view.version));
    return view;
  }

  @Post() @HttpCode(202) @Roles('CUSTOMER', 'NVVH') @ApiBearerAuth() @Idempotent({ required: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true }) @ApiAcceptedResponse({ type: ReservationAccepted, headers: { Location: { schema: { type: 'string' } }, 'Retry-After': { schema: { type: 'string' } } } })
  async create(@Body() dto: CreateOrderDto, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<ReservationAccepted> {
    const accepted = await this.reservations.submit(scope, dto);
    res.setHeader('Location', `/api/v1/reservation-requests/${accepted.requestId}`).setHeader('Retry-After', '1');
    return accepted;
  }

  @Post('quote') @HttpCode(200) @Roles('CUSTOMER', 'NVVH') @ApiBearerAuth() @ApiExtraModels(QuoteView, ExtensionQuoteView)
  @ApiOkResponse({ schema: { oneOf: [{ $ref: getSchemaPath(QuoteView) }, { $ref: getSchemaPath(ExtensionQuoteView) }] } })
  quote(@Body() dto: QuoteRequestDto, @Scope() scope: AccessScope) {
    return dto.rentalOrderId ? this.extensions.quote(scope, dto.rentalOrderId, dto.returnAt) : this.quotes.quote(scope, dto as QuoteDto);
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/extend') @HttpCode(202) @Roles('CUSTOMER', 'NVVH') @ApiBearerAuth() @Idempotent({ required: true }) @ApiHeader({ name: 'Idempotency-Key', required: true }) @ApiAcceptedResponse({ type: ReservationAccepted })
  async extend(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ExtendOrderDto, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<ReservationAccepted> {
    const accepted = await this.extensions.submit(scope, id, dto.returnAt);
    res.setHeader('Location', `/api/v1/reservation-requests/${accepted.requestId}`).setHeader('Retry-After', '1');
    return accepted;
  }
}

@ApiTags('reservation-requests')
@Controller('reservation-requests')
export class ReservationRequestsController {
  constructor(private readonly reservations: ReservationService) {}

  @Get(':id') @Roles('CUSTOMER', 'NVVH', 'ROM') @ApiBearerAuth() @ApiOkResponse({ type: ReservationView })
  async get(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope, @Res({ passthrough: true }) res: Response): Promise<ReservationView> {
    const view = await this.reservations.get(scope, id);
    if (view.status === 'QUEUED') res.setHeader('Retry-After', '1');
    return view;
  }
}

@ApiTags('customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly orders: OrdersService) {}

  @Get(':id/rental-history') @Roles('NVVH', 'ROM') @ApiBearerAuth() @ApiOkResponse({ type: RentalHistoryView })
  history(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope) {
    return this.orders.history(scope, id);
  }
}
