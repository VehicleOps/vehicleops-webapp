import { installQueue } from '../src/platform/queue-install';

const url = process.env.DATABASE_URL_MIGRATE;
if (!url) throw new Error('DATABASE_URL_MIGRATE là bắt buộc');
installQueue(url).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
