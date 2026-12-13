import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { CONFIG, type AppConfig } from '../../platform/config';
import { PolicyModule } from '../policy/policy.module';
import { AccountSecurityService } from './account-security.service';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { AssignableUsersController } from './assignable-users.controller';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { BranchesController } from './branches.controller';
import { BranchesService } from './branches.service';
import { ConsentsController } from './consents.controller';
import { ConsentsService } from './consents.service';
import { CustomerAccountsService } from './customer-accounts.service';
import { MeController } from './me.controller';
import { MeService } from './me.service';
import { PasswordResetService } from './password-reset.service';
import { PrincipalService } from './principal';
import { RoleAssignmentService } from './role-assignment.service';
import { SessionService } from './session.service';

@Module({
  imports: [
    PolicyModule,
    JwtModule.registerAsync({ inject: [CONFIG], useFactory: (config: AppConfig) => ({ secret: config.jwtSigningKey, signOptions: { algorithm: 'HS256' } }) }),
  ],
  controllers: [AuthController, MeController, AccountsController, BranchesController, ConsentsController, AssignableUsersController],
  providers: [AccountSecurityService, CustomerAccountsService, ConsentsService, AuthService, MeService, AccountsService, BranchesService, PasswordResetService, RoleAssignmentService, PrincipalService, SessionService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [CustomerAccountsService, PrincipalService, SessionService, ConsentsService],
})
export class IdentityModule {}
