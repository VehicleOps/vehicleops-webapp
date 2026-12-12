import { Controller, Get, Inject, Post, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { PrismaClient } from '@prisma/client';
import { Public } from '../platform/access/decorators';
import { problems } from '../platform/problem';
import { MemoryMailer } from './memory-mailer';
import { seedDemo } from './seed';
import { TestClock } from './test-clock';

export const OWNER_DATABASE_URL = Symbol('OWNER_DATABASE_URL');

// Thay cho `/demo/*` của mock (docs/backend/07 mục 3). Chỉ được nạp từ điểm khởi động của môi trường test.
@ApiExcludeController()
@Controller('demo')
export class TestSupportController {
  private readonly owner: PrismaClient;

  constructor(
    @Inject(OWNER_DATABASE_URL) url: string,
    private readonly clock: TestClock,
    private readonly mailer: MemoryMailer,
  ) {
    this.owner = new PrismaClient({ datasources: { db: { url } } });
  }

  @Public() @Post('reset')
  async reset(): Promise<{ ok: true }> {
    const tables = await this.owner.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'role')`;
    await this.owner.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
    await this.owner.$executeRawUnsafe('DELETE FROM pgboss.job');
    this.clock.reset();
    this.mailer.clear();
    await seedDemo(this.owner);
    return { ok: true };
  }

  @Public() @Post('clock/advance')
  advance(@Query('minutes') minutes = '0'): { now: string } {
    this.clock.advance(Number(minutes));
    return { now: this.clock.now().toISOString() };
  }

  // Thay cho email: lấy liên kết đặt lại mật khẩu trong thư vừa "gửi".
  @Public() @Get('password-reset-token')
  passwordResetToken(@Query('email') email: string): { token: string } {
    const mail = [...this.mailer.sent].reverse().find((m) => m.to === email.toLowerCase() && m.subject.startsWith('Đặt lại mật khẩu'));
    const token = /dat-lai-mat-khau\/([\w-]+)/.exec(mail?.text ?? '')?.[1];
    if (!token) throw problems.notFound('Chưa có thư đặt lại mật khẩu');
    return { token };
  }
}
