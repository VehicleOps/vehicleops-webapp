import { Module } from '@nestjs/common';
import { PaymentsController, ShiftsController } from './finance.controller';
import { PaymentsService } from './payments.service';
import { ShiftsService } from './shifts.service';

@Module({ controllers: [ShiftsController, PaymentsController], providers: [PaymentsService, ShiftsService], exports: [PaymentsService] })
export class FinanceModule {}
