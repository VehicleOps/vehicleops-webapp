import { Module } from '@nestjs/common';
import { ModelsController, PricesController } from './fleet.controller';
import { ModelsService } from './models.service';
import { PricesService } from './prices.service';
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

@Module({ controllers: [ModelsController, PricesController, VehiclesController], providers: [ModelsService, PricesService, VehiclesService], exports: [ModelsService, PricesService] })
export class FleetModule {}
