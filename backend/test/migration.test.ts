import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appQuery } from './helpers';

let db: Client;
beforeAll(async () => {
  db = new Client({ connectionString: process.env.TEST_DATABASE_URL_MIGRATE });
  await db.connect();
});
afterAll(() => db.end());

describe('migration gốc trên PostgreSQL thật', () => {
  it('tạo đủ 59 bảng nghiệp vụ và các bảng kỹ thuật', async () => {
    const { rows } = await db.query(
      `SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`,
    );
    expect(rows[0].n).toBe(59 + 7);
  });

  it('tạo trigger và view của nhóm', async () => {
    const t = await db.query(`SELECT count(*)::int AS n FROM pg_trigger WHERE NOT tgisinternal`);
    expect(t.rows[0].n).toBeGreaterThan(40);
    const v = await db.query(`SELECT count(*)::int AS n FROM information_schema.views WHERE table_schema = 'public'`);
    expect(v.rows[0].n).toBeGreaterThanOrEqual(5);
  });

  it('có extension btree_gist và bốn vai trò', async () => {
    const e = await db.query(`SELECT 1 FROM pg_extension WHERE extname = 'btree_gist'`);
    expect(e.rowCount).toBe(1);
    const r = await db.query(`SELECT name FROM role ORDER BY name`);
    expect(r.rows.map((x) => x.name)).toEqual(['BRANCH_MANAGER', 'DIRECTOR', 'IT_ADMIN', 'NVVH']);
  });

  // Trigger đổi thời điểm sang ngày (return_at::date, current_date) theo múi giờ phiên.
  it('phiên của ứng dụng tính ngày theo giờ Việt Nam', async () => {
    const [row] = await appQuery<{ late: string; early: string }>(`SELECT '2026-12-12T23:30:00+07:00'::timestamptz::date::text AS late, '2026-12-12T00:30:00+07:00'::timestamptz::date::text AS early`);
    expect(row).toEqual({ late: '2026-12-12', early: '2026-12-12' });
  });
});
