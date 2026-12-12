import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { FleetModule } from '../fleet/fleet.module';
import { IdentityModule } from '../identity/identity.module';
import { PolicyModule } from '../policy/policy.module';
import { AvailabilityService } from './availability.service';
import { OrderCommandsService } from './order-commands.service';
import { OrdersService } from './orders.service';
import { QuoteService } from './quote.service';
import { AvailabilityController, RentalOrdersController, ReservationRequestsController, CustomersController } from './rental.controller';
import { ReservationProcessor } from './reservation.processor';
import { ReservationService } from './reservation.service';
import { RiskService } from './risk.service';

@Module({ imports: [FinanceModule, FleetModule, IdentityModule, PolicyModule], controllers: [AvailabilityController, RentalOrdersController, ReservationRequestsController, CustomersController], providers: [AvailabilityService, QuoteService, ReservationService, ReservationProcessor, RiskService, OrdersService, OrderCommandsService] })
export class RentalModule {}
