import { Injectable } from '@nestjs/common';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { problems } from '../../platform/problem';
import { CONSENT_PURPOSES, PolicyService } from '../policy/policy.service';

export interface ConsentView {
  purpose: string;
  title: string;
  required: boolean;
  accepted: boolean;
  acceptedAt: string | null;
  withdrawnAt: string | null;
  versionNo: number | null;
  currentVersionNo: number;
  needsReaccept: boolean;
}

const ACTIVE_ORDER_STATUSES = ['CONFIRMED', 'PENDING_APPROVAL', 'IN_PROGRESS', 'OVERDUE'];

@Injectable()
export class ConsentsService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly policies: PolicyService) {}

  async list(customerId: string): Promise<{ items: ConsentView[]; meta: { requiresAction: boolean } }> {
    const current = await this.policies.currentVersions(CONSENT_PURPOSES.map((c) => c.purpose));
    // Bản ghi mới nhất của từng mục đích là trạng thái hiện tại; các bản cũ giữ làm bằng chứng (FR-28).
    const records = await this.db.client.consentRecord.findMany({
      where: { customer_id: customerId, policy_version: { policy: { policy_type: { in: CONSENT_PURPOSES.map((c) => c.purpose) } } } },
      include: { policy_version: { select: { policy: { select: { policy_type: true } } } } },
      orderBy: { granted_at: 'desc' },
    });
    const items = CONSENT_PURPOSES.flatMap((c): ConsentView[] => {
      const cur = current.get(c.purpose);
      if (!cur) return [];
      const latest = records.find((r) => r.policy_version.policy.policy_type === c.purpose);
      const accepted = !!latest && !latest.withdrawn_at;
      return [{
        purpose: c.purpose, title: cur.title, required: c.required, accepted,
        acceptedAt: latest?.granted_at.toISOString() ?? null, withdrawnAt: latest?.withdrawn_at?.toISOString() ?? null,
        versionNo: latest?.version_no ?? null, currentVersionNo: cur.versionNo, needsReaccept: accepted && latest.version_no !== cur.versionNo,
      }];
    });
    return { items, meta: { requiresAction: items.some((i) => i.needsReaccept || (i.required && !i.accepted)) } };
  }

  async grant(customerId: string, items: { purpose: string; versionNo: number }[]): Promise<{ items: ConsentView[] }> {
    if (items.length === 0) throw problems.validation([{ field: 'items', code: 'REQUIRED' }]);
    const current = await this.policies.currentVersions(CONSENT_PURPOSES.map((c) => c.purpose));
    const unknown = items.findIndex((i) => !CONSENT_PURPOSES.some((c) => c.purpose === i.purpose));
    if (unknown >= 0) throw problems.validation([{ field: `items[${unknown}].purpose`, code: 'INVALID_VALUE' }]);
    const outdated = items.flatMap((i, idx) => (current.get(i.purpose)?.versionNo === i.versionNo ? [] : [{ code: 'TERMS_VERSION_OUTDATED', target: `items[${idx}].versionNo`, purpose: i.purpose }]));
    if (outdated.length > 0) throw problems.guardFailed('Phiên bản điều khoản không còn hiện hành', outdated);

    await this.db.run(async (tx) => {
      const state = await this.list(customerId);
      for (const i of items) {
        const now = state.items.find((s) => s.purpose === i.purpose);
        if (now?.accepted && now.versionNo === i.versionNo) continue;
        await tx.consentRecord.create({ data: { customer_id: customerId, policy_id: current.get(i.purpose)!.policyId, version_no: i.versionNo, granted_at: this.clock.now() } });
      }
    });
    const after = await this.list(customerId);
    return { items: after.items.filter((v) => items.some((i) => i.purpose === v.purpose)) };
  }

  async withdraw(customerId: string, purpose: string): Promise<ConsentView> {
    const spec = CONSENT_PURPOSES.find((c) => c.purpose === purpose);
    if (!spec) throw problems.notFound('Không có mục đồng ý này');
    return this.db.run(async (tx) => {
      await this.db.lock('account', [customerId]);
      const state = (await this.list(customerId)).items.find((i) => i.purpose === purpose);
      if (!state) throw problems.notFound('Không có mục đồng ý này');
      if (!state.accepted) throw problems.conflict('INVALID_TRANSITION', 'Mục này chưa được đồng ý hoặc đã rút lại');
      if (spec.required) {
        const active = await tx.rentalOrder.findMany({ where: { customer_id: customerId, status: { in: ACTIVE_ORDER_STATUSES } }, select: { id: true } });
        if (active.length > 0) {
          throw problems.guardFailed('Không rút được sự đồng ý bắt buộc khi còn đơn hiệu lực', [{ code: 'ACTIVE_ORDERS_EXIST', target: 'rentalOrder', orderIds: active.map((o) => o.id) }]);
        }
      }
      const latest = await tx.consentRecord.findFirstOrThrow({
        where: { customer_id: customerId, withdrawn_at: null, policy_version: { policy: { policy_type: purpose } } },
        orderBy: { granted_at: 'desc' },
      });
      await tx.consentRecord.update({ where: { id: latest.id }, data: { withdrawn_at: this.clock.now() } });
      return (await this.list(customerId)).items.find((i) => i.purpose === purpose)!;
    });
  }
}
