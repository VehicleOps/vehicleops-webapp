import 'reflect-metadata';
import { CONFIG, type AppConfig } from '../platform/config';
import { createTestApp } from './create-app';

// Khởi động API cho E2E: `NODE_ENV=test ENABLE_TEST_SUPPORT=1 node dist-test/src/test-support/main.js`.
createTestApp()
  .then(async ({ app }) => app.listen(app.get<AppConfig>(CONFIG).port))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
