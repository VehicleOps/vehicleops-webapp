import { PgBoss } from 'pg-boss';
import { PGBOSS_SCHEMA, QUEUE_POLICY, QUEUES, SHORT_LIVED_SECONDS } from './queue';

// Chạy bằng tài khoản migrate: cài schema pgboss, tạo hàng đợi, cấp quyền dùng cho app_role.
export async function installQueue(migrateUrl: string): Promise<void> {
  const boss = new PgBoss({ connectionString: migrateUrl, schema: PGBOSS_SCHEMA });
  await boss.start();
  // Cùng thời gian giữ ngắn như ở QueueService.send, áp cả cho tác vụ lỗi hay bị bỏ lại.
  const retention = { retentionSeconds: SHORT_LIVED_SECONDS, deleteAfterSeconds: SHORT_LIVED_SECONDS };
  for (const name of Object.values(QUEUES)) {
    const policy = QUEUE_POLICY[name];
    // Chính sách chỉ đặt được lúc tạo; hàng đợi giữ lịch đặt thời gian giữ theo từng tác vụ.
    if (policy) await boss.createQueue(name, { policy });
    else {
      await boss.createQueue(name, retention);
      await boss.updateQueue(name, retention);
    }
  }
  await boss.stop({ graceful: true });

  const { Client } = await import('pg');
  const client = new Client({ connectionString: migrateUrl });
  await client.connect();
  try {
    await client.query(`GRANT USAGE ON SCHEMA ${PGBOSS_SCHEMA} TO app_role`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${PGBOSS_SCHEMA} TO app_role`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${PGBOSS_SCHEMA} TO app_role`);
    await client.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${PGBOSS_SCHEMA} TO app_role`);
  } finally {
    await client.end();
  }
}
