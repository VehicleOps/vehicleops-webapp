import { Controller, Get, Headers, Injectable, type OnModuleDestroy, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';

const POLL_MS = 2000;
const HEARTBEAT_MS = 25_000;
// Đóng trước khi access token hết hạn để giao diện nối lại bằng token mới và quyền được kiểm lại.
const MAX_STREAM_MS = 10 * 60_000;
// Giao dịch có thể ghi nhận muộn hơn thời điểm của dòng: đọc lùi một đoạn và bỏ dòng đã gửi.
const LOOKBACK_MS = 10_000;
const REPLAY_MS = 10 * 60_000;

// Sự kiện chỉ mang loại, mã và trạng thái; giao diện đọc lại dữ liệu qua API (Mục 11.7).
@Injectable()
export class EventStreams implements OnModuleDestroy {
  private readonly open = new Set<() => void>();

  constructor(private readonly db: Database, private readonly clock: Clock) {}

  onModuleDestroy(): void {
    for (const close of [...this.open]) close();
  }

  private async pending(scope: AccessScope, since: Date) {
    const client = this.db.client;
    const [notices, events] = await Promise.all([
      client.notification.findMany({ where: { recipient_account_id: scope.accountId, sent_at: { gte: since } }, select: { id: true, sent_at: true }, orderBy: { sent_at: 'asc' }, take: 100 }),
      client.auditEvent.findMany({
        where: {
          occurred_at: { gte: since }, entity_id: { not: null },
          entity_type: { in: ['RentalOrder', 'Deposit', 'Vehicle', 'Inspection', 'Incident', 'MaintenanceOrder', 'ShiftHandover'] },
          ...(scope.audience === 'internal' && !scope.allBranches && { branch_id: { in: scope.branchIds } }),
        },
        select: { id: true, entity_type: true, entity_id: true, to_state: true, occurred_at: true }, orderBy: { occurred_at: 'asc' }, take: 200,
      }),
    ]);
    // Khách chỉ nhận thay đổi của đơn và sự cố của mình.
    let visible = events;
    if (scope.audience === 'customer') {
      const ids = events.map((e) => e.entity_id!);
      const [orders, incidents] = await Promise.all([
        client.rentalOrder.findMany({ where: { customer_id: scope.customerId!, id: { in: events.filter((e) => e.entity_type === 'RentalOrder').map((e) => e.entity_id!) } }, select: { id: true } }),
        client.incident.findMany({ where: { rental_order: { customer_id: scope.customerId! }, id: { in: events.filter((e) => e.entity_type === 'Incident').map((e) => e.entity_id!) } }, select: { id: true } }),
      ]);
      const own = new Set([...orders, ...incidents].map((x) => x.id));
      visible = ids.length ? events.filter((e) => own.has(e.entity_id!)) : [];
    }
    return [
      ...notices.map((n) => ({ key: n.id, at: n.sent_at!, type: 'notification.created', data: { id: n.id } })),
      ...visible.map((e) => ({ key: e.id, at: e.occurred_at, type: 'entity.updated', data: { entityType: e.entity_type, entityId: e.entity_id, status: e.to_state } })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
  }

  stream(scope: AccessScope, lastEventId: string | undefined, res: Response): void {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    const now = this.clock.now().getTime();
    const last = Number(lastEventId);
    let cursor = Number.isFinite(last) && last > 0 ? Math.max(last, now - REPLAY_MS) : now;
    const sent = new Map<string, number>();
    let busy = false;

    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        for (const event of await this.pending(scope, new Date(cursor - LOOKBACK_MS))) {
          if (sent.has(event.key) || event.at.getTime() <= cursor - LOOKBACK_MS) continue;
          sent.set(event.key, event.at.getTime());
          cursor = Math.max(cursor, event.at.getTime());
          if (!res.writableEnded) res.write(`id: ${event.at.getTime()}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
        }
        for (const [key, at] of sent) if (at < cursor - LOOKBACK_MS) sent.delete(key);
      } catch {
        close();
      } finally {
        busy = false;
      }
    };
    const timers = [
      setInterval(() => void poll(), POLL_MS),
      setInterval(() => res.write(': heartbeat\n\n'), HEARTBEAT_MS),
      setTimeout(() => close(), MAX_STREAM_MS),
    ];
    const close = () => {
      timers.forEach((t) => clearInterval(t));
      this.open.delete(close);
      if (!res.writableEnded) res.end();
    };
    this.open.add(close);
    res.on('close', close);
  }
}

@ApiTags('events')
@ApiBearerAuth()
@Controller('events')
export class EventsController {
  constructor(private readonly streams: EventStreams) {}

  @Get('stream') @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC', 'IT_ADMIN') @ApiOkResponse({ description: 'text/event-stream: notification.created, entity.updated' })
  stream(@Scope() scope: AccessScope, @Headers('last-event-id') lastEventId: string | undefined, @Res() res: Response): void {
    this.streams.stream(scope, lastEventId, res);
  }
}
