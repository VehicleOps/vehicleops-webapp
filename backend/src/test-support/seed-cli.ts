import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import { seedDemo } from './seed';

if (process.env.NODE_ENV === 'production') throw new Error('Không chạy dữ liệu mẫu ở production');
const url = process.env.DATABASE_URL_MIGRATE;
if (!url) throw new Error('DATABASE_URL_MIGRATE là bắt buộc');
const prisma = new PrismaClient({ datasources: { db: { url } } });
seedDemo(prisma)
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
