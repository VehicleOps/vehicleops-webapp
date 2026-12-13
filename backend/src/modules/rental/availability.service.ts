import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { problems, type ProblemDetail } from '../../platform/problem';
import { parseInstant } from '../../platform/vn-date';
import { ModelsService } from '../fleet/models.service';
import { ParametersService } from '../policy/parameters.service';
import type { VehicleModelView } from '../fleet/models.dto';
import type { AvailabilityQuery, AvailabilityView, ModelSuggestion } from './rental.dto';

// Đồng hồ máy khách có thể chậm vài giây khi chọn "nhận ngay".
const PAST_TOLERANCE_MS = 60_000;

export interface Period {
  start: Date;
  end: Date;
}

export function parsePeriod(from: { field: string; value: string }, to: { field: string; value: string }, now: Date, beforeCode: string): Period {
  const start = parseInstant(from.value);
  const end = parseInstant(to.value);
  const errors: ProblemDetail[] = [];
  if (!start) errors.push({ field: from.field, code: 'INVALID_DATE' });
  else if (start.getTime() < now.getTime() - PAST_TOLERANCE_MS) errors.push({ field: from.field, code: 'IN_PAST' });
  if (!end) errors.push({ field: to.field, code: 'INVALID_DATE' });
  else if (start && end <= start) errors.push({ field: to.field, code: beforeCode });
  if (errors.length > 0) throw problems.validation(errors);
  return { start: start!, end: end! };
}

@Injectable()
export class AvailabilityService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly models: ModelsService, private readonly parameters: ParametersService) {}

  // Mẫu còn xe tại từng chi nhánh đang hoạt động. Khả dụng dựa vào lịch giữ (đã gồm đệm) cộng đệm của chính
  // lượt đang hỏi, xe bảo dưỡng chưa có ngày kết thúc thì loại xe cho tới khi sửa xong. Giấy tờ phải còn hạn đến ngày trả (C6).
  private async freeModels(period: Period): Promise<{ branchId: string; modelId: string }[]> {
    const buffer = await this.parameters.current('BUFFER_MINUTES');
    const endWithBuffer = new Date(period.end.getTime() + buffer * 60_000);
    return this.db.client.$queryRaw<{ branchId: string; modelId: string }[]>(Prisma.sql`
      SELECT DISTINCT v.managing_branch_id AS "branchId", v.model_id AS "modelId"
        FROM vehicle v
        JOIN branch b ON b.id = v.managing_branch_id AND b.is_active
       WHERE v.status NOT IN ('MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED')
         AND NOT EXISTS (SELECT 1 FROM vehicle_schedule_hold h
                          WHERE h.vehicle_id = v.id AND h.is_active
                            AND tstzrange(h.start_at, h.end_at) && tstzrange(${period.start}, ${endWithBuffer}))
         AND fn_vehicle_docs_valid(v.id, ${period.end}::timestamptz::date)`);
  }

  // Quy tắc nền của phần gợi ý, luôn có; RP02_ENABLED chỉ quyết định việc sắp theo dự báo nhu cầu (P7).
  private sameType(wanted: VehicleModelView, free: VehicleModelView[]): ModelSuggestion[] {
    return free.filter((m) => m.vehicleType === wanted.vehicleType && m.id !== wanted.id).map((m) => ({ vehicleModelId: m.id, brand: m.brand, modelName: m.modelName, dailyRate: m.dailyRate! }));
  }

  private async bookableModels() {
    // Mẫu chưa có giá thì chưa đặt được.
    return (await this.models.list({})).items.filter((m) => m.dailyRate !== null && m.depositAmount !== null);
  }

  async suggestions(modelId: string, branchId: string, period: Period): Promise<ModelSuggestion[]> {
    const [free, all] = await Promise.all([this.freeModels(period), this.bookableModels()]);
    const wanted = all.find((m) => m.id === modelId);
    return wanted ? this.sameType(wanted, all.filter((m) => free.some((f) => f.branchId === branchId && f.modelId === m.id))) : [];
  }

  async search(query: AvailabilityQuery): Promise<AvailabilityView> {
    const period = parsePeriod({ field: 'from', value: query.from }, { field: 'to', value: query.to }, this.clock.now(), 'BEFORE_FROM');
    const branch = await this.db.client.branch.findFirst({ where: { id: query.branchId, is_active: true }, select: { id: true } });
    if (!branch) throw problems.validation([{ field: 'branchId', code: 'INVALID_VALUE' }]);

    const free = await this.freeModels(period);
    const all = await this.bookableModels();
    const matching = all.filter((m) => (!query.vehicleType || m.vehicleType === query.vehicleType) && (!query.energySource || m.energySource === query.energySource));
    const freeAt = (branchId: string, modelId: string) => free.some((f) => f.branchId === branchId && f.modelId === modelId);
    const items = matching.filter((m) => freeAt(branch.id, m.id)).map((m) => ({ ...m, available: true }));

    const wanted = all.find((m) => m.id === query.vehicleModelId);
    const suggestions = wanted && !freeAt(branch.id, wanted.id) ? this.sameType(wanted, all.filter((m) => freeAt(branch.id, m.id))) : [];
    const alternativeBranchIds = items.length > 0 ? [] : [...new Set(free.filter((f) => f.branchId !== branch.id && matching.some((m) => m.id === f.modelId)).map((f) => f.branchId))];
    return { branchId: branch.id, from: period.start.toISOString(), to: period.end.toISOString(), items, suggestions, alternativeBranchIds };
  }
}
