import { Module } from '@nestjs/common';
import { ParametersController } from './parameters.controller';
import { ParametersService } from './parameters.service';
import { PolicyService } from './policy.service';
import { TermsController } from './terms.controller';
import { TermsService } from './terms.service';

@Module({ controllers: [TermsController, ParametersController], providers: [PolicyService, ParametersService, TermsService], exports: [PolicyService, ParametersService] })
export class PolicyModule {}
