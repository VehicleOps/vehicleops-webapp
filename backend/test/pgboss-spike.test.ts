import { PrismaClient } from '@prisma/client';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { queueDbOf } from '../src/platform/queue';

// P1-5 / R-02: tác vụ pg-boss phải cùng sinh, cùng mất với giao dịch Prisma.
let prisma: PrismaClient;
let boss: PgBoss;

beforeAll(async () => {
  const owner = new PgBoss({ connectionString: process.env.TEST_DATABASE_URL_MIGRATE!, schema: 'pgboss' });
  await owner.start();
  await owner.createQueue('spike');
  await owner.stop({ graceful: true });
  const { Client } = await import('pg');
  const c = new Client({ connectionString: process.env.TEST_DATABASE_URL_MIGRATE });
  await c.connect();
  await c.query('GRANT USAGE ON SCHEMA pgboss TO app_role; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO app_role; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgboss TO app_role;');
  await c.end();

  prisma = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL! } } });
  boss = new PgBoss({ connectionString: process.env.TEST_DATABASE_URL!, schema: 'pgboss', migrate: false, createSchema: false, supervise: false, schedule: false });
  await boss.start();
});
afterAll(async () => {
  await boss.stop({ graceful: true });
  await prisma.$disconnect();
});

describe('spike P1-5', () => {
  it('rollback giao dịch thì tác vụ biến mất', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await boss.send('spike', { n: 'rolled-back' }, { db: queueDbOf(tx) });
        throw new Error('hủy');
      }),
    ).rejects.toThrow('hủy');
    const jobs = await prisma.$queryRawUnsafe<{ data: { n: string } }[]>(`SELECT data FROM pgboss.job WHERE name = 'spike'`);
    expect(jobs.filter((j) => j.data.n === 'rolled-back')).toHaveLength(0);
  });

  it('cam kết giao dịch thì tác vụ tồn tại và nhận được', async () => {
    await prisma.$transaction(async (tx) => {
      await boss.send('spike', { n: 'committed' }, { db: queueDbOf(tx) });
    });
    const [job] = await boss.fetch<{ n: string }>('spike');
    expect(job?.data.n).toBe('committed');
  });
});
