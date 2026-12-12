import { Injectable } from '@nestjs/common';
import type { PolicyVersion } from '@prisma/client';
import type { AccessScope } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { etagOf } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { isVnDate, startOfVnDay, vnDateOf } from '../../platform/vn-date';
import { CONSENT_PURPOSES, RENTAL_TERMS } from './policy.service';

export type TermsStatus = 'DRAFT' | 'SCHEDULED' | 'CURRENT' | 'SUPERSEDED';

export const TERMS_KINDS: Record<string, string> = {
  [RENTAL_TERMS]: 'Điều khoản thuê xe',
  SERVICE_PROCESSING: 'Xử lý dữ liệu để cung cấp dịch vụ thuê xe',
  IDENTITY_DOCUMENTS: 'Lưu giấy tờ định danh và giấy phép lái xe',
  MARKETING: 'Nhận thông tin ưu đãi',
  AI_PERSONALIZATION: 'Gợi ý mẫu xe phù hợp bằng AI',
};

export interface TermsView {
  id: string;
  kind: string;
  version: string;
  status: TermsStatus;
  effectiveFrom: string | null;
  createdBy: string;
  createdAt: string;
  publishedAt: string | null;
  contentLength: number;
  content?: string;
  etag: string;
}

type Row = PolicyVersion & { policy: { policy_type: string } };
const MANAGER_ROLES = ['GIAM_DOC', 'ROM', 'IT_ADMIN'];

export const termsId = (policyId: string, versionNo: number): string => `${policyId}:${versionNo}`;

function parseId(id: string): { policyId: string; versionNo: number } | null {
  const m = /^([0-9a-f-]{36}):(\d{1,6})$/i.exec(id);
  return m ? { policyId: m[1]!, versionNo: Number(m[2]) } : null;
}

@Injectable()
export class TermsService {
  constructor(private readonly db: Database, private readonly clock: Clock) {}

  private status(row: Row): TermsStatus {
    if (row.status === 'draft') return 'DRAFT';
    if (row.status === 'archived') return 'SUPERSEDED';
    return row.effective_from && row.effective_from > this.clock.now() ? 'SCHEDULED' : 'CURRENT';
  }

  private view(row: Row, withContent: boolean): TermsView {
    return {
      id: termsId(row.policy_id, row.version_no), kind: row.policy.policy_type, version: String(row.version_no), status: this.status(row),
      effectiveFrom: row.effective_from ? vnDateOf(row.effective_from) : null, createdBy: row.author_staff_id,
      createdAt: row.created_at.toISOString(), publishedAt: row.published_at?.toISOString() ?? null,
      contentLength: row.content.length, ...(withContent && { content: row.content }), etag: etagOf(row.version),
    };
  }

  // Khách chưa đăng nhập chỉ thấy bản hiện hành; khách đã đăng nhập thấy thêm bản cũ; quản lý thấy cả nháp.
  private visible(scope: AccessScope | undefined): TermsStatus[] {
    if (!scope) return ['CURRENT'];
    return MANAGER_ROLES.includes(scope.activeRole) ? ['DRAFT', 'SCHEDULED', 'CURRENT', 'SUPERSEDED'] : ['CURRENT', 'SUPERSEDED'];
  }

  private async find(id: string): Promise<Row | null> {
    const key = parseId(id);
    if (!key) return null;
    return this.db.client.policyVersion.findUnique({ where: { policy_id_version_no: { policy_id: key.policyId, version_no: key.versionNo } }, include: { policy: { select: { policy_type: true } } } });
  }

  async list(scope: AccessScope | undefined, statuses: string[]): Promise<TermsView[]> {
    const rows = await this.db.client.policyVersion.findMany({ include: { policy: { select: { policy_type: true } } }, orderBy: { created_at: 'desc' } });
    const visible = this.visible(scope);
    return rows.map((r) => this.view(r, false)).filter((v) => visible.includes(v.status) && (statuses.length === 0 || statuses.includes(v.status)));
  }

  async get(id: string, scope: AccessScope | undefined): Promise<TermsView> {
    const row = await this.find(id);
    if (!row || !this.visible(scope).includes(this.status(row))) throw problems.notFound('Không có phiên bản điều khoản');
    return this.view(row, true);
  }

  private checkDraft(input: { content?: string; effectiveFrom?: string }, partial: boolean): void {
    const errors = [];
    if (!partial || input.content !== undefined) {
      const text = input.content?.trim() ?? '';
      if (!text) errors.push({ field: 'content', code: 'REQUIRED' });
      else if (text.length < 20) errors.push({ field: 'content', code: 'TOO_SHORT' });
      else if (input.content!.length > 50_000) errors.push({ field: 'content', code: 'TOO_LONG' });
    }
    if (!partial || input.effectiveFrom !== undefined) {
      if (!input.effectiveFrom) errors.push({ field: 'effectiveFrom', code: 'REQUIRED' });
      else if (!isVnDate(input.effectiveFrom)) errors.push({ field: 'effectiveFrom', code: 'INVALID_DATE' });
      else if (input.effectiveFrom < vnDateOf(this.clock.now())) errors.push({ field: 'effectiveFrom', code: 'MUST_NOT_BE_PAST' });
    }
    if (errors.length > 0) throw problems.validation(errors);
  }

  async create(actorId: string, input: { kind: string; content: string; effectiveFrom: string }): Promise<TermsView> {
    const title = TERMS_KINDS[input.kind];
    if (!title) throw problems.validation([{ field: 'kind', code: 'INVALID_VALUE' }]);
    this.checkDraft(input, false);
    return this.db.run(async (tx) => {
      // Trigger của nhóm chỉ cho Giám đốc tạo văn bản và tự đánh số phiên bản (MAX + 1).
      const policy = (await tx.policy.findFirst({ where: { policy_type: input.kind } })) ?? (await tx.policy.create({ data: { title, policy_type: input.kind } }));
      const created = await tx.policyVersion.create({
        data: { policy_id: policy.id, content: input.content.trim(), status: 'draft', effective_from: startOfVnDay(input.effectiveFrom), author_staff_id: actorId },
        include: { policy: { select: { policy_type: true } } },
      });
      return this.view(created, true);
    });
  }

  async updateDraft(id: string, input: { content?: string; effectiveFrom?: string }, ifMatch: string | undefined): Promise<TermsView> {
    const key = parseId(id);
    if (!key) throw problems.notFound('Không có phiên bản điều khoản');
    this.checkDraft(input, true);
    return this.db.run(async (tx) => {
      const row = await tx.policyVersion.findUnique({ where: { policy_id_version_no: { policy_id: key.policyId, version_no: key.versionNo } }, include: { policy: { select: { policy_type: true } } } });
      if (!row) throw problems.notFound('Không có phiên bản điều khoản');
      if (row.status !== 'draft') throw problems.conflict('INVALID_TRANSITION', `Chỉ sửa được bản nháp, hiện ${this.status(row)}`);
      const version = this.parseIfMatch(ifMatch);
      const done = await tx.policyVersion.updateMany({
        where: { policy_id: key.policyId, version_no: key.versionNo, status: 'draft', version },
        data: { ...(input.content !== undefined && { content: input.content.trim() }), ...(input.effectiveFrom !== undefined && { effective_from: startOfVnDay(input.effectiveFrom) }), version: { increment: 1 } },
      });
      if (done.count === 0) throw problems.versionConflict('Bản ghi vừa được cập nhật bởi người khác');
      return this.view((await this.find(id))!, true);
    });
  }

  private parseIfMatch(header: string | undefined): number {
    if (!header) throw problems.preconditionRequired('Lệnh ghi phải kèm If-Match');
    const m = /^"v(\d+)"$/.exec(header.trim());
    if (!m) throw problems.versionConflict('If-Match không hợp lệ');
    return Number(m[1]);
  }

  // Công bố có ngày hiệu lực ở tương lai chờ nhóm xem lại trigger tự lưu trữ bản cũ (ERD-19): hiện chỉ công bố được bản có hiệu lực từ hôm nay trở về trước.
  async publish(id: string, ifMatch: string | undefined): Promise<TermsView & { effect: 'IMMEDIATE'; customersToReaccept: number }> {
    const key = parseId(id);
    if (!key) throw problems.notFound('Không có phiên bản điều khoản');
    return this.db.run(async (tx) => {
      const row = await tx.policyVersion.findUnique({ where: { policy_id_version_no: { policy_id: key.policyId, version_no: key.versionNo } }, include: { policy: { select: { policy_type: true } } } });
      if (!row) throw problems.notFound('Không có phiên bản điều khoản');
      if (row.status !== 'draft') throw problems.conflict('INVALID_TRANSITION', `Không có chuyển trạng thái "publish" từ ${this.status(row)}`);
      const version = this.parseIfMatch(ifMatch);
      if (row.version !== version) throw problems.versionConflict('Bản ghi vừa được cập nhật bởi người khác');
      this.checkDraftDate(row);
      const now = this.clock.now();
      const done = await tx.policyVersion.updateMany({
        where: { policy_id: key.policyId, version_no: key.versionNo, status: 'draft', version },
        data: { status: 'published', published_at: now, version: { increment: 1 } },
      });
      if (done.count === 0) throw problems.versionConflict('Bản ghi vừa được cập nhật bởi người khác');
      const kind = row.policy.policy_type;
      const customersToReaccept = await this.countReaccept(tx, key.policyId, key.versionNo, kind);
      return { ...this.view((await this.find(id))!, true), effect: 'IMMEDIATE' as const, customersToReaccept };
    });
  }

  private checkDraftDate(row: Row): void {
    if (!row.effective_from || vnDateOf(row.effective_from) > vnDateOf(this.clock.now())) {
      throw problems.guardFailed('Chưa hỗ trợ công bố phiên bản có ngày hiệu lực ở tương lai', [{ code: 'NOT_ELIGIBLE', target: 'effectiveFrom' }]);
    }
  }

  // Số khách đang đồng ý bản cũ của mục đích này sẽ phải đồng ý lại (KH-02d, KH-03b).
  private async countReaccept(tx: typeof this.db.client, policyId: string, versionNo: number, kind: string): Promise<number> {
    if (!CONSENT_PURPOSES.some((c) => c.purpose === kind)) return 0;
    const rows = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM (
        SELECT DISTINCT ON (customer_id) customer_id, version_no, withdrawn_at FROM consent_record
        WHERE policy_id = ${policyId}::uuid ORDER BY customer_id, granted_at DESC) latest
      WHERE withdrawn_at IS NULL AND version_no < ${versionNo}`;
    return rows[0]?.n ?? 0;
  }
}
