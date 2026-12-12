import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { installQueue } from '../src/platform/queue-install';

let container: StartedPostgreSqlContainer | undefined;

// Một PostgreSQL 16 thật cho cả bộ test; migration chạy đúng như môi trường thật.
export async function setup() {
  container = await new PostgreSqlContainer('postgres:16').withDatabase('vehicleops').start();
  const admin = container.getConnectionUri();
  const admin_client = new Client({ connectionString: admin });
  await admin_client.connect();
  await admin_client.query(`CREATE ROLE app_role NOLOGIN`);
  await admin_client.query(`CREATE ROLE vehicleops_app LOGIN PASSWORD 'vehicleops_app' IN ROLE app_role`);
  await admin_client.end();

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: admin },
    stdio: 'inherit',
    shell: true,
  });

  await installQueue(admin);

  const app = new URL(admin);
  app.username = 'vehicleops_app';
  app.password = 'vehicleops_app';
  process.env.TEST_DATABASE_URL_MIGRATE = admin;
  process.env.TEST_DATABASE_URL = app.toString();
}

export async function teardown() {
  await container?.stop();
}
