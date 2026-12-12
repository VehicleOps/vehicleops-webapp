import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { CONFIG, type AppConfig } from './platform/config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(app.get<AppConfig>(CONFIG).port);
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
