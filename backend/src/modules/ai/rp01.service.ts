import { Injectable } from '@nestjs/common';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { ParametersService } from '../policy/parameters.service';
import { checkedModel, type ModelTier, type ProposalInput, type Tier } from './rp01';
import { Rp01Adapter } from './rp01.adapter';

type Evaluation = { baseline: Tier; ai: ModelTier | null; modelVersion: string };

@Injectable()
export class Rp01Service {
  constructor(private readonly db: Database, private readonly clock: Clock,
    private readonly parameters: ParametersService, private readonly adapter: Rp01Adapter) {}

  async evaluate(input: ProposalInput, baseline: Tier): Promise<Evaluation> {
    const now = this.clock.now();
    const enabled = await this.parameters.current('RP01_ENABLED', now);
    const response = enabled === 1 ? await this.adapter.suggest(input, await this.parameters.current('RP01_TIMEOUT', now)) : null;
    const ai = response && checkedModel(response.output, baseline);
    return { baseline, ai, modelVersion: ai && response ? response.model : 'rules-v1' };
  }

  async save(tx: Tx, incidentId: string, input: ProposalInput, result: Evaluation) {
    return tx.aiProposal.create({
      data: {
        incident_id: incidentId, model_version: result.modelVersion, input_snapshot: input,
        output: { baseline: result.baseline, ai: result.ai },
        result_source: result.ai ? 'AI' : 'RULES', processed_at: this.clock.now(),
      },
      select: { id: true, result_source: true },
    });
  }

  async latest(ids: string[]) {
    const views = new Map<string, {
      incidentId: string; modelVersion: string; generatedBy: string; aiAvailable: boolean;
      baseline: Tier; ai: ModelTier | null;
      effective: Tier;
    }>();
    if (!ids.length) return views;
    const rows = await this.db.client.aiProposal.findMany({
      where: { incident_id: { in: ids } }, orderBy: [{ processed_at: 'desc' }, { id: 'desc' }],
      distinct: ['incident_id'], select: { incident_id: true, output: true, result_source: true, model_version: true },
    });
    for (const row of rows) {
      const { baseline, ai } = row.output as { baseline: Tier; ai: ModelTier | null };
      const { severity, priority, blocksOperation, suggestedAction, rationale } = ai ?? baseline;
      views.set(row.incident_id, {
        effective: { severity, priority, blocksOperation, suggestedAction, rationale },
        incidentId: row.incident_id, modelVersion: row.model_version,
        generatedBy: row.result_source, aiAvailable: ai !== null, baseline, ai,
      });
    }
    return views;
  }
}
