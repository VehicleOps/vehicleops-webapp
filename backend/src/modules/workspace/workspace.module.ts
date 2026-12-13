import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { IncidentModule } from '../incident/incident.module';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { DecisionInboxService } from './decision-inbox.service';
import { EventsController, EventStreams } from './events.controller';
import { RecordsController } from './records.controller';
import { RecordsService } from './records.service';
import { NotificationsService } from './notifications.service';
import { WorkQueueService } from './work-queue.service';
import { NotificationsController, WorkspaceController } from './workspace.controller';

@Module({
  imports: [FinanceModule, IncidentModule, MaintenanceModule],
  controllers: [NotificationsController, WorkspaceController, RecordsController, EventsController],
  providers: [DecisionInboxService, NotificationsService, WorkQueueService, RecordsService, EventStreams],
})
export class WorkspaceModule {}
