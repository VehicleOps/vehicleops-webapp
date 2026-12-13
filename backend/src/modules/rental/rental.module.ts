import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { FinanceModule } from '../finance/finance.module';
import { FleetModule } from '../fleet/fleet.module';
import { IdentityModule } from '../identity/identity.module';
import { IncidentModule } from '../incident/incident.module';
import { InspectionModule } from '../inspection/inspection.module';
import { PolicyModule } from '../policy/policy.module';
import { AvailabilityService } from './availability.service';
import { ContractService } from './contract.service';
import { ExtensionService } from './extension.service';
import { OrderCommandsService } from './order-commands.service';
import { OrdersService } from './orders.service';
import { QuoteService } from './quote.service';
import { CustomerAccountsController, HandoverReadinessController } from './renter.controller';
import { RenterService } from './renter.service';
import { HandoverController, ReturnController, SignatureUploadedGuard, WriteOffController } from './handover.controller';
import { HandoverService } from './handover.service';
import { ReturnService } from './return.service';
import { AvailabilityController, RentalOrdersController, ReservationRequestsController, CustomersController } from './rental.controller';
import { ReservationProcessor } from './reservation.processor';
import { ReservationService } from './reservation.service';
import { RiskService } from './risk.service';

@Module({ imports: [FilesModule, FinanceModule, FleetModule, IdentityModule, IncidentModule, InspectionModule, PolicyModule], controllers: [AvailabilityController, RentalOrdersController, ReservationRequestsController, CustomersController, CustomerAccountsController, HandoverReadinessController, HandoverController, ReturnController, WriteOffController], providers: [ReturnService, HandoverService, SignatureUploadedGuard, RenterService, AvailabilityService, QuoteService, ReservationService, ReservationProcessor, RiskService, ExtensionService, OrdersService, OrderCommandsService, ContractService] })
export class RentalModule {}
