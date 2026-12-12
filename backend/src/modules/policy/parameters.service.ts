import { Injectable } from '@nestjs/common';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { etagOf, assertIfMatch } from '../../platform/occ';
import { problems } from '../../platform/problem';
import { isVnDate, startOfVnDay, vnDateOf } from '../../platform/vn-date';
import { PARAMETERS, type ParameterSpec, crossConstraintErrors, specOf } from './parameters.registry';

export interface ParameterView {
  key: string;
  group: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  valueType: 'NUMBER' | 'BOOLEAN';
  customerVisible: boolean;
  version: number;
  effectiveFrom: string | null;
  etag: string;
}

@Injectable()
export class ParametersService {
  constructor(private readonly db: Database, private readonly clock: Clock) {}

  private async rows(tx: Tx, keys?: string[]) {
    return tx.policyParameter.findMany({ where: keys ? { param_key: { in: keys } } : {}, orderBy: { effective_from: 'asc' } });
  }

  // Giá trị có hiệu lực tại một thời điểm = dòng có effective_from lớn nhất không vượt thời điểm đó (fn_param của nhóm).
  private valueAt(spec: ParameterSpec, rows: Awaited<ReturnType<ParametersService['rows']>>, at: Date): { value: number; effectiveFrom: Date | null } {
    const mine = rows.filter((r) => r.param_key === spec.key && r.effective_from <= at);
    const last = mine[mine.length - 1];
    return last ? { value: Number(last.value), effectiveFrom: last.effective_from } : { value: spec.default, effectiveFrom: null };
  }

  private view(spec: ParameterSpec, rows: Awaited<ReturnType<ParametersService['rows']>>, at: Date): ParameterView {
    const { value, effectiveFrom } = this.valueAt(spec, rows, at);
    // Bản ghi chỉ thêm nên số bản ghi của khóa là phiên bản: không cần cột version trên bảng bất biến.
    const version = rows.filter((r) => r.param_key === spec.key).length + 1;
    return {
      key: spec.key, group: spec.group, value, unit: spec.unit, min: spec.min, max: spec.max,
      valueType: spec.boolean ? 'BOOLEAN' : 'NUMBER', customerVisible: spec.customerVisible ?? false,
      version, effectiveFrom: effectiveFrom ? vnDateOf(effectiveFrom) : null, etag: etagOf(version),
    };
  }

  async list(opts: { group?: string; customerOnly: boolean }): Promise<ParameterView[]> {
    const now = this.clock.now();
    const rows = await this.rows(this.db.client);
    return PARAMETERS
      .filter((p) => (!opts.group || p.group === opts.group.toUpperCase()) && (!opts.customerOnly || p.customerVisible))
      .map((p) => this.view(p, rows, now));
  }

  async get(key: string, customerOnly: boolean): Promise<ParameterView> {
    const spec = specOf(key);
    if (!spec || (customerOnly && !spec.customerVisible)) throw problems.notFound('Không có tham số');
    return this.view(spec, await this.rows(this.db.client, [key]), this.clock.now());
  }

  // Giá trị đang áp dụng, cho các module khác đọc (tham số không bao giờ viết cứng ở nơi dùng).
  async current(key: string, at: Date = this.clock.now()): Promise<number> {
    const spec = specOf(key);
    if (!spec) throw new Error(`Tham số ${key} không có trong danh mục`);
    return this.valueAt(spec, await this.rows(this.db.client, [key]), at).value;
  }

  async set(actorId: string, key: string, input: { value: unknown; effectiveFrom?: string }, ifMatch: string | undefined): Promise<ParameterView> {
    const spec = specOf(key);
    if (!spec) throw problems.notFound('Không có tham số');
    const value = input.value;
    if (typeof value !== 'number' || !Number.isFinite(value)) throw problems.validation([{ field: 'value', code: 'INVALID_VALUE' }]);
    if (value < spec.min || value > spec.max || (spec.boolean && ![0, 1].includes(value))) throw problems.validation([{ field: 'value', code: 'OUT_OF_RANGE' }], `Giá trị phải trong miền ${spec.min} đến ${spec.max}`);

    const now = this.clock.now();
    let effective = now;
    if (input.effectiveFrom !== undefined) {
      if (!isVnDate(input.effectiveFrom)) throw problems.validation([{ field: 'effectiveFrom', code: 'INVALID_DATE' }]);
      if (input.effectiveFrom < vnDateOf(now)) throw problems.validation([{ field: 'effectiveFrom', code: 'MUST_NOT_BE_PAST' }]);
      // Không hồi tố (trigger của nhóm): hôm nay nghĩa là có hiệu lực ngay lúc lưu.
      effective = new Date(Math.max(startOfVnDay(input.effectiveFrom).getTime(), now.getTime()));
    }

    return this.db.run(async (tx) => {
      // Bản ghi chỉ thêm không có dòng để khóa, nên tuần tự hóa theo khóa tham số để hai người lưu cùng lúc không cùng thắng.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`policy_parameter:${key}`}))`;
      const all = await this.rows(tx);
      const version = all.filter((r) => r.param_key === key).length + 1;
      assertIfMatch(ifMatch, version);

      const values: Record<string, number> = {};
      for (const p of PARAMETERS) values[p.key] = this.valueAt(p, all, effective).value;
      values[key] = value;
      const cross = crossConstraintErrors(values, key);
      if (cross.length > 0) throw problems.guardFailed('Giá trị vi phạm ràng buộc giữa các tham số', cross);

      // Nhật ký do trigger của nhóm ghi (trg_policy_parameter_audit); chỉ Giám đốc được chèn (trigger kiểm).
      await tx.policyParameter.create({ data: { changed_by_staff_id: actorId, param_key: key, value: String(value), effective_from: effective, changed_at: now } });
      return this.view(spec, await this.rows(tx, [key]), now);
    });
  }
}
