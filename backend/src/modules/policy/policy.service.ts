import { Injectable } from '@nestjs/common';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';

// Mục đích đồng ý (C-79): mỗi mục đích là một văn bản (policy_type = mã mục đích) có phiên bản riêng.
export const CONSENT_PURPOSES = [
  { purpose: 'SERVICE_PROCESSING', required: true },
  { purpose: 'IDENTITY_DOCUMENTS', required: true },
  { purpose: 'MARKETING', required: false },
  { purpose: 'AI_PERSONALIZATION', required: false },
] as const;
export const RENTAL_TERMS = 'RENTAL_TERMS';

export interface CurrentVersion {
  policyId: string;
  policyType: string;
  title: string;
  versionNo: number;
  content: string;
  effectiveFrom: Date | null;
}

@Injectable()
export class PolicyService {
  constructor(private readonly db: Database, private readonly clock: Clock) {}

  // Phiên bản hiện hành: đã published và đã tới ngày hiệu lực; lấy số phiên bản cao nhất.
  async currentVersions(policyTypes: string[]): Promise<Map<string, CurrentVersion>> {
    const now = this.clock.now();
    const policies = await this.db.client.policy.findMany({
      where: { policy_type: { in: policyTypes } },
      select: {
        id: true,
        title: true,
        policy_type: true,
        versions: {
          where: { status: 'published', OR: [{ effective_from: null }, { effective_from: { lte: now } }] },
          orderBy: { version_no: 'desc' },
          take: 1,
        },
      },
    });
    const out = new Map<string, CurrentVersion>();
    for (const p of policies) {
      const v = p.versions[0];
      if (v) {
        out.set(p.policy_type, { policyId: p.id, policyType: p.policy_type, title: p.title, versionNo: v.version_no, content: v.content, effectiveFrom: v.effective_from });
      }
    }
    return out;
  }
}
