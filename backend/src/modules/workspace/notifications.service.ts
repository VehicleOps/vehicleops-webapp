import { Injectable } from '@nestjs/common';
import type { Notification } from '@prisma/client';
import type { AccessScope } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { type PageQuery, pageWindow } from '../../platform/pagination';
import { problems } from '../../platform/problem';
import type { NotificationPage, NotificationView, UnreadCount } from './workspace.dto';

// Đường dẫn trong ứng dụng nhận; loại chưa có màn thì không kèm liên kết.
const LINKS: Record<string, Record<string, string>> = {
  CUSTOMER: { RentalOrder: '/don/', Incident: '/su-co/' },
  NVVH: { RentalOrder: '/don/', Incident: '/su-co/', MaintenanceOrder: '/bao-duong/', ShiftHandover: '/ca/tiep-nhan/' },
  ROM: { RentalOrder: '/don/', ShiftHandover: '/ca/' },
};

@Injectable()
export class NotificationsService {
  constructor(private readonly db: Database, private readonly clock: Clock) {}

  private view(scope: AccessScope, row: Notification): NotificationView {
    const prefix = row.ref_type ? LINKS[scope.activeRole]?.[row.ref_type] : undefined;
    return { id: row.id, title: row.content, link: prefix && row.ref_id ? prefix + row.ref_id : null, createdAt: (row.sent_at ?? new Date(0)).toISOString(), read: row.read_at !== null };
  }

  private unread(accountId: string): Promise<number> {
    return this.db.client.notification.count({ where: { recipient_account_id: accountId, read_at: null } });
  }

  async list(scope: AccessScope, query: PageQuery): Promise<NotificationPage> {
    const where = { recipient_account_id: scope.accountId };
    const { page, pageSize, skip, take } = pageWindow(query);
    const [rows, total, unreadCount] = await Promise.all([
      this.db.client.notification.findMany({ where, orderBy: [{ sent_at: 'desc' }, { id: 'desc' }], skip, take }),
      this.db.client.notification.count({ where }),
      this.unread(scope.accountId),
    ]);
    return { items: rows.map((r) => this.view(scope, r)), meta: { total, page, pageSize, unreadCount } };
  }

  // Thông báo của người khác trả 404 để không lộ là có tồn tại.
  async mark(scope: AccessScope, id: string, read: boolean): Promise<NotificationView> {
    const where = { id, recipient_account_id: scope.accountId };
    await this.db.client.notification.updateMany({ where: { ...where, ...(read && { read_at: null }) }, data: { read_at: read ? this.clock.now() : null } });
    const row = await this.db.client.notification.findFirst({ where });
    if (!row) throw problems.notFound('Không có thông báo');
    return this.view(scope, row);
  }

  async readAll(scope: AccessScope): Promise<UnreadCount> {
    await this.db.client.notification.updateMany({ where: { recipient_account_id: scope.accountId, read_at: null }, data: { read_at: this.clock.now() } });
    return { unreadCount: await this.unread(scope.accountId) };
  }
}
