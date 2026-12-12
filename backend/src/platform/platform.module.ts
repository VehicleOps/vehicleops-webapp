import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditService } from './audit';
import { AuditController } from './audit.controller';
import { Clock, SystemClock } from './clock';
import { CONFIG, loadConfig } from './config';
import { Database } from './database';
import { HealthController } from './health.controller';
import { IdempotencyInterceptor } from './idempotency';
import { Mailer, SmtpMailer } from './mailer';
import { QueueService } from './queue';

@Global()
@Module({
  controllers: [HealthController, AuditController],
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig() },
    { provide: Clock, useClass: SystemClock },
    { provide: Mailer, useClass: SmtpMailer },
    Database,
    AuditService,
    QueueService,
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
  ],
  exports: [CONFIG, Clock, Mailer, Database, AuditService, QueueService],
})
export class PlatformModule {}
