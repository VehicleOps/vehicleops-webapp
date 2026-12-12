import { Module } from '@nestjs/common';
import { DepositsController, PaymentsController, ShiftsController } from './finance.controller';
import { DepositsService } from './deposits.service';
import { PaymentsService } from './payments.service';
import { SettlementService } from './settlement.service';
import { ShiftsService } from './shifts.service';

@Module({ controllers: [ShiftsController, PaymentsController, DepositsController], providers: [DepositsService, SettlementService, PaymentsService, ShiftsService], exports: [DepositsService, SettlementService, PaymentsService] })
export class FinanceModule {}
