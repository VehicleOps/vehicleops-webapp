import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { PolicyModule } from '../policy/policy.module';
import { MaintenanceController } from './maintenance.controller';
import { MaintenanceService } from './maintenance.service';

@Module({ imports: [FilesModule, PolicyModule], controllers: [MaintenanceController], providers: [MaintenanceService], exports: [MaintenanceService] })
export class MaintenanceModule {}
