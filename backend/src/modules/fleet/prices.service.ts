import { Injectable } from '@nestjs/common';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { problems, type ProblemDetail } from '../../platform/problem';
import { isVnDate, startOfVnDay, vnDateOf } from '../../platform/vn-date';

export interface Rates {
  dailyRate: number;
  hourlyRate: number;
  depositAmount: number;
}

export interface PriceItem extends Rates {
  vehicleModelId: string;
}

export interface PriceListView {
  id: string;
  status: 'CURRENT' | 'SCHEDULED' | 'SUPERSEDED';
  effectiveFrom: string;
  version: number;
  items: PriceItem[];
}

@Injectable()
export class PricesService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService) {}

  // Giá và cọc đang hiệu lực tại một thời điểm của từng mẫu xe (một bảng giá và một mức cọc không chồng khoảng, ex_*_period).
  async currentRates(modelIds: string[], tx: Tx = this.db.client, at: Date = this.clock.now()): Promise<Map<string, Rates>> {
    const out = new Map<string, Rates>();
    if (modelIds.length === 0) return out;
    const window = { effective_from: { lte: at }, OR: [{ effective_to: null }, { effective_to: { gt: at } }], model_id: { in: modelIds } };
    const [prices, deposits] = await Promise.all([tx.priceList.findMany({ where: window }), tx.depositRate.findMany({ where: window })]);
    for (const p of prices) {
      const d = deposits.find((x) => x.model_id === p.model_id);
      if (d) out.set(p.model_id, { dailyRate: Number(p.daily_rate), hourlyRate: Number(p.hourly_rate), depositAmount: Number(d.amount) });
    }
    return out;
  }

  // Đặt giá mới: đóng khoảng hiệu lực của giá đang mở rồi mở khoảng mới; giá cũ giữ nguyên cho đơn đã chốt (BR-S15).
  async insertRates(tx: Tx, modelId: string, r: Rates, from: Date): Promise<string> {
    await tx.priceList.updateMany({ where: { model_id: modelId, effective_to: null }, data: { effective_to: from } });
    await tx.depositRate.updateMany({ where: { model_id: modelId, effective_to: null }, data: { effective_to: from } });
    const price = await tx.priceList.create({ data: { model_id: modelId, daily_rate: r.dailyRate, hourly_rate: r.hourlyRate, effective_from: from } });
    await tx.depositRate.create({ data: { model_id: modelId, amount: r.depositAmount, effective_from: from } });
    return price.id;
  }

  // Mỗi bảng giá là nhóm các dòng cùng thời điểm hiệu lực (không có bản ghi riêng); id là thời điểm đó dạng ISO 8601.
  async list(): Promise<{ items: PriceListView[]; meta: { total: number } }> {
    const now = this.clock.now();
    const [prices, deposits] = await Promise.all([this.db.client.priceList.findMany({ orderBy: { effective_from: 'desc' } }), this.db.client.depositRate.findMany()]);
    const groups = new Map<string, PriceListView>();
    for (const p of prices) {
      const d = deposits.find((x) => x.model_id === p.model_id && x.effective_from.getTime() === p.effective_from.getTime());
      if (!d) continue;
      const id = p.effective_from.toISOString();
      const status = p.effective_from > now ? 'SCHEDULED' : !p.effective_to || p.effective_to > now ? 'CURRENT' : 'SUPERSEDED';
      const g = groups.get(id) ?? { id, status, effectiveFrom: vnDateOf(p.effective_from), version: 1, items: [] };
      g.items.push({ vehicleModelId: p.model_id, dailyRate: Number(p.daily_rate), hourlyRate: Number(p.hourly_rate), depositAmount: Number(d.amount) });
      groups.set(id, g);
    }
    const order = { CURRENT: 0, SCHEDULED: 1, SUPERSEDED: 2 } as const;
    const items = [...groups.values()].sort((a, b) => order[a.status] - order[b.status] || b.effectiveFrom.localeCompare(a.effectiveFrom));
    return { items, meta: { total: items.length } };
  }

  async create(input: { effectiveFrom: string; items: PriceItem[] }): Promise<PriceListView> {
    const now = this.clock.now();
    const errors: ProblemDetail[] = [];
    if (!isVnDate(input.effectiveFrom)) errors.push({ field: 'effectiveFrom', code: 'INVALID_DATE' });
    else if (input.effectiveFrom < vnDateOf(now)) errors.push({ field: 'effectiveFrom', code: 'MUST_NOT_BE_PAST' });
    if (errors.length > 0) throw problems.validation(errors);
    const from = new Date(Math.max(startOfVnDay(input.effectiveFrom).getTime(), now.getTime()));
    const ids = input.items.map((i) => i.vehicleModelId);
    if (new Set(ids).size !== ids.length) throw problems.validation([{ field: 'items', code: 'INVALID_VALUE' }]);

    await this.db.run(async (tx) => {
      const known = await tx.vehicleModel.findMany({ where: { id: { in: ids } }, select: { id: true } });
      const bad = input.items.flatMap((i, idx) => (known.some((k) => k.id === i.vehicleModelId) ? [] : [{ field: `items[${idx}].vehicleModelId`, code: 'INVALID_VALUE' }]));
      if (bad.length > 0) throw problems.validation(bad);
      // Giá mới phải bắt đầu sau mọi khoảng giá đã có của mẫu xe, nếu không khoảng hiệu lực sẽ chồng nhau.
      const later = await tx.priceList.findFirst({ where: { model_id: { in: ids }, effective_from: { gte: from } }, select: { id: true } });
      if (later) throw problems.validation([{ field: 'effectiveFrom', code: 'LESS_THAN_PREVIOUS' }]);
      const created: string[] = [];
      for (const i of input.items) created.push(await this.insertRates(tx, i.vehicleModelId, i, from));
      // Lưu vết gắn với dòng giá đầu tiên vì bảng giá là nhóm dòng, không có bản ghi riêng.
      await this.audit.record({ action: 'CREATE', entityType: 'PriceList', entityId: created[0]!, payload: { effectiveFrom: input.effectiveFrom, models: ids.length } });
    });
    const list = await this.list();
    return list.items.find((l) => l.id === from.toISOString())!;
  }
}
