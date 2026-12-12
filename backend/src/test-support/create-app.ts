import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import { Clock } from '../platform/clock';
import { Mailer } from '../platform/mailer';
import { Storage } from '../platform/storage';
import { MemoryMailer } from './memory-mailer';
import { MemoryStorage } from './memory-storage';
import { TestClock } from './test-clock';
import { TestSupportModule } from './test-support.module';

export interface TestApp {
  app: INestApplication;
  clock: TestClock;
  mailer: MemoryMailer;
}

// Từ chối chạy ngoài môi trường test (docs/backend/07 mục 3).
export function assertTestEnvironment(): void {
  if (process.env.NODE_ENV !== 'test' || process.env.ENABLE_TEST_SUPPORT !== '1') {
    throw new Error('test-support chỉ chạy khi NODE_ENV=test và ENABLE_TEST_SUPPORT=1');
  }
}

export async function createTestApp(extra: NonNullable<Parameters<typeof AppModule.with>[0]> = []): Promise<TestApp> {
  assertTestEnvironment();
  const clock = new TestClock();
  const mailer = new MemoryMailer();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.with([TestSupportModule, ...extra])] })
    .overrideProvider(Clock).useValue(clock)
    .overrideProvider(Mailer).useValue(mailer)
    .overrideProvider(Storage).useValue(new MemoryStorage())
    .overrideProvider(TestClock).useValue(clock)
    .overrideProvider(MemoryMailer).useValue(mailer)
    .compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return { app, clock, mailer };
}
