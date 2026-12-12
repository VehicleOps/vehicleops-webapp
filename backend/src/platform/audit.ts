import { Injectable } from '@nestjs/common';
import { Database } from './database';
import { currentRequest } from './request-context';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId: string;
  entityVersion?: number;
  fromState?: string;
  toState?: string;
  payload?: Record<string, unknown>;
  branchId?: string | null;
  actorId?: string | null;
}

// Chỉ ghi các lệnh mà trigger của nhóm không tự ghi (công bố điều khoản, đổi tham số, đổi chi nhánh xe).
@Injectable()
export class AuditService {
  constructor(private readonly db: Database) {}

  async record(entry: AuditEntry): Promise<void> {
    const ctx = currentRequest();
    await this.db.client.auditEvent.create({
      data: {
        actor_account_id: entry.actorId === undefined ? (ctx?.actorId ?? null) : entry.actorId,
        branch_id: entry.branchId ?? null,
        actor_role: ctx?.actorRole ?? null,
        action: entry.action,
        entity_type: entry.entityType,
        entity_id: entry.entityId,
        entity_version: entry.entityVersion ?? null,
        from_state: entry.fromState ?? null,
        to_state: entry.toState ?? null,
        payload: entry.payload as never,
        request_id: ctx?.requestId ?? null,
      },
    });
  }
}
