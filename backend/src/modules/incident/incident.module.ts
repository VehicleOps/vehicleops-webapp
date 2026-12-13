import { Module } from '@nestjs/common';
import { Rp01Adapter } from '../ai/rp01.adapter';
import { Rp01Service } from '../ai/rp01.service';
import { PolicyModule } from '../policy/policy.module';
import { ProposalProcessor } from './proposal.processor';
import { FilesModule } from '../files/files.module';
import { FinanceModule } from '../finance/finance.module';
import { IncidentDecisionService } from './decision.service';
import { IncidentDisputeService } from './dispute.service';
import { IncidentController, IncidentPhotosGuard } from './incident.controller';
import { IncidentService } from './incident.service';
import { AssignmentsService } from './assignments.service';
import { AssignmentsController, ViolationsController } from './field.controller';
import { ViolationsService } from './violations.service';

@Module({
  imports: [FilesModule, FinanceModule, PolicyModule], controllers: [IncidentController, AssignmentsController, ViolationsController],
  providers: [AssignmentsService, ViolationsService, IncidentPhotosGuard, IncidentService, IncidentDecisionService, IncidentDisputeService, Rp01Adapter, Rp01Service, ProposalProcessor],
  exports: [IncidentService, Rp01Service],
})
export class IncidentModule {}
