import { Injectable } from '@nestjs/common';
import { Database } from '../../platform/database';
import { MODEL_SCHEMA, type ProposalInput } from './rp01';

@Injectable()
export class Rp01Adapter {
  constructor(private readonly db: Database) {}

  // Chỉ giao thức máy chủ nội bộ không cần khóa. Cấu hình bí mật của nhà cung cấp thuộc HT-09.
  async suggest(input: ProposalInput, timeoutSeconds: number): Promise<{ output: unknown; model: string } | null> {
    const setting = await this.db.client.integrationSetting.findUnique({ where: { key: 'llm' } });
    const config = setting?.value;
    if (setting?.is_secret || !config || typeof config !== 'object' || Array.isArray(config)
      || config.enabled !== true || config.vendor !== 'LOCAL' || typeof config.endpoint !== 'string'
      || typeof config.model !== 'string' || !config.model.trim() || config.model.length > 50) return null;

    try {
      const url = new URL(config.endpoint);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
      const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
        body: JSON.stringify({ model: config.model, input, schema: MODEL_SCHEMA }),
        signal: AbortSignal.timeout(Math.ceil(Math.min(60, timeoutSeconds) * 1000)),
      });
      if (!response.ok) return null;
      return { output: await response.json(), model: config.model };
    } catch {
      // Không đưa nội dung phản hồi, prompt hay địa chỉ dịch vụ vào log.
      return null;
    }
  }
}
