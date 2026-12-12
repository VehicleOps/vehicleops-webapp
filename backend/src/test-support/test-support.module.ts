import { Module } from '@nestjs/common';
import { MemoryMailer } from './memory-mailer';
import { OWNER_DATABASE_URL, TestSupportController } from './test-support.controller';
import { TestClock } from './test-clock';

@Module({
  controllers: [TestSupportController],
  providers: [
    TestClock,
    MemoryMailer,
    { provide: OWNER_DATABASE_URL, useFactory: () => process.env.DATABASE_URL_MIGRATE ?? '' },
  ],
  exports: [TestClock, MemoryMailer],
})
export class TestSupportModule {}
