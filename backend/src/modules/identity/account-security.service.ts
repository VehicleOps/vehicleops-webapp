import { Injectable } from '@nestjs/common';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import type { Tx } from '../../platform/database';
import { QUEUES, QueueService } from '../../platform/queue';
import { SessionService } from './session.service';

export const maskEmail = (email: string): string => {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 2)}***@${domain}`;
};
export const maskPhone = (phone: string): string => `${phone.slice(0, 3)}***${phone.slice(-2)}`;

// Đổi email, điện thoại là đường chiếm tài khoản (liên kết đặt lại gửi về địa chỉ mới), nên mọi lần đổi
// hủy liên kết đang chờ, thu hồi phiên và báo về địa chỉ cũ (BR-P10: IT Admin không được đổi chính sách).
@Injectable()
export class AccountSecurityService {
  constructor(
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly queue: QueueService,
    private readonly sessions: SessionService,
  ) {}

  async onContactChanged(tx: Tx, change: { accountId: string; email: { from: string | null; to: string } | null; phone: { from: string; to: string } | null; keepFamilyId?: string }): Promise<void> {
    await tx.passwordResetToken.updateMany({ where: { account_id: change.accountId, used_at: null }, data: { used_at: this.clock.now() } });
    await this.sessions.revokeAll(change.accountId, change.keepFamilyId, tx);
    const oldEmail = change.email?.from;
    if (oldEmail) {
      await this.queue.send(QUEUES.email, {
        to: oldEmail,
        subject: 'Thông tin liên hệ tài khoản VehicleOps đã thay đổi',
        text: `Email đăng nhập của tài khoản vừa được đổi sang ${maskEmail(change.email!.to)}. Nếu không phải bạn thực hiện, hãy liên hệ quản trị hệ thống ngay.`,
      });
    }
    await this.audit.record({
      action: 'CONTACT_CHANGE', entityType: 'Account', entityId: change.accountId,
      payload: {
        ...(change.email && { email: { from: change.email.from && maskEmail(change.email.from), to: maskEmail(change.email.to) } }),
        ...(change.phone && { phone: { from: maskPhone(change.phone.from), to: maskPhone(change.phone.to) } }),
      },
    });
  }

  // Gán vai trò Giám đốc mở quyền đổi chính sách: báo cho các Giám đốc đang hoạt động khác để phát hiện việc gán trái phép (người vừa được gán không cần báo).
  async onDirectorGranted(tx: Tx, accountId: string, fullName: string): Promise<void> {
    const directors = await tx.account.findMany({
      where: { status: 'ACTIVE', id: { not: accountId }, staff: { role_assignments: { some: { revoked_at: null, role: { name: 'DIRECTOR' } } } } },
      select: { id: true, email: true },
    });
    const content = `Tài khoản ${fullName} vừa được gán vai trò Giám đốc.`;
    for (const d of directors) {
      await tx.notification.create({ data: { recipient_account_id: d.id, notif_type: 'DIRECTOR_GRANTED', channel: 'IN_APP', content, ref_type: 'Account', ref_id: accountId, sent_at: this.clock.now() } });
      // Giám đốc là nhân viên nên trigger bảo đảm có email.
      await this.queue.send(QUEUES.email, { to: d.email!, subject: 'Có tài khoản mới được gán vai trò Giám đốc', text: `${content} Nếu bạn không biết việc này, hãy liên hệ quản trị hệ thống.` });
    }
  }
}
