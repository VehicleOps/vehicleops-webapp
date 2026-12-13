import { Module } from '@nestjs/common';
import { DepositsController, PaymentsController, ShiftsController } from './finance.controller';
import { DepositsService } from './deposits.service';
import { HandoversController } from './handovers.controller';
import { HandoversService } from './handovers.service';
import { PaymentsService } from './payments.service';
import { SettlementService } from './settlement.service';
import { ShiftsService } from './shifts.service';

@Module({ controllers: [ShiftsController, PaymentsController, DepositsController, HandoversController], providers: [DepositsService, HandoversService, SettlementService, PaymentsService, ShiftsService], exports: [DepositsService, HandoversService, SettlementService, PaymentsService] })
export class FinanceModule {}
