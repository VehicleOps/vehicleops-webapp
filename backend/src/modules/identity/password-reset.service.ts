import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database } from '../../platform/database';
import { QUEUES, QueueService } from '../../platform/queue';

export const RESET_TTL_MINUTES = 30;
export const sha256 = (v: string): string => createHash('sha256').update(v).digest('hex');

const maskEmail = (email: string): string => {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 2)}***@${domain}`;
};

@Injectable()
export class PasswordResetService {
  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly queue: QueueService,
  ) {}

  // Tạo token một lần (chỉ lưu băm) và đưa thư vào hàng đợi cùng giao dịch. Trả email đã che để báo IT Admin.
  async issue(account: { id: string; email: string }, audience: 'customer' | 'internal'): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.run(async (tx) => {
      await tx.passwordResetToken.updateMany({ where: { account_id: account.id, used_at: null }, data: { used_at: this.clock.now() } });
      await tx.passwordResetToken.create({
        // created_at theo đồng hồ ứng dụng: CSDL so nó với used_at, expires_at.
        data: { account_id: account.id, token_hash: sha256(token), created_at: this.clock.now(), expires_at: new Date(this.clock.now().getTime() + RESET_TTL_MINUTES * 60_000) },
      });
      const base = audience === 'customer' ? this.config.customerAppUrl : this.config.internalAppUrl;
      await this.queue.send(QUEUES.email, {
        to: account.email,
        subject: 'Đặt lại mật khẩu VehicleOps',
        text: `Liên kết đặt lại mật khẩu có hiệu lực ${RESET_TTL_MINUTES} phút:\n${base}/dat-lai-mat-khau/${token}\nNếu bạn không yêu cầu, hãy bỏ qua thư này.`,
      });
    });
    return maskEmail(account.email);
  }
}
