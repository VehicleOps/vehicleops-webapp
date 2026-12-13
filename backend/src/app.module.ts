import { type DynamicModule, Module } from '@nestjs/common';
import { FilesModule } from './modules/files/files.module';
import { FinanceModule } from './modules/finance/finance.module';
import { FleetModule } from './modules/fleet/fleet.module';
import { IdentityModule } from './modules/identity/identity.module';
import { IncidentModule } from './modules/incident/incident.module';
import { InspectionModule } from './modules/inspection/inspection.module';
import { PolicyModule } from './modules/policy/policy.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { RentalModule } from './modules/rental/rental.module';
import { PlatformModule } from './platform/platform.module';

@Module({ imports: [PlatformModule, PolicyModule, IdentityModule, FleetModule, FilesModule, FinanceModule, IncidentModule, InspectionModule, RentalModule, WorkspaceModule] })
export class AppModule {
  // test-support chỉ vào qua đây từ điểm khởi động riêng của môi trường test, không bao giờ từ main.ts.
  static with(extra: DynamicModule['imports'] = []): DynamicModule {
    return { module: AppModule, imports: [PlatformModule, PolicyModule, IdentityModule, FleetModule, FilesModule, FinanceModule, IncidentModule, InspectionModule, RentalModule, WorkspaceModule, ...(extra ?? [])] };
  }
}
