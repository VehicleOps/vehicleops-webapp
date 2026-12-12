import { Injectable } from '@nestjs/common';
import type { EnergySource, VehicleModel, VehicleType } from '@prisma/client';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { Database, type Tx } from '../../platform/database';
import { assertIfMatch, etagOf } from '../../platform/occ';
import { problems, type ProblemDetail } from '../../platform/problem';
import type { CreateModelDto, UpdateModelDto, VehicleModelView } from './models.dto';
import { PricesService } from './prices.service';

type Spec = { vehicleType: VehicleType; energySource: EnergySource; seatingCapacity: number; engineCc: number | null; motorPowerKw: number | null };

// Ràng buộc ck_vehicle_model_* của nhóm kiểm trước để trả 400 theo trường thay vì lỗi CSDL.
export function specErrors(s: Spec): ProblemDetail[] {
  const e: ProblemDetail[] = [];
  if (s.energySource === 'GASOLINE') {
    if (s.engineCc === null) e.push({ field: 'engineCc', code: 'REQUIRED' });
    if (s.motorPowerKw !== null) e.push({ field: 'motorPowerKw', code: 'INVALID_VALUE' });
  } else {
    if (s.motorPowerKw === null) e.push({ field: 'motorPowerKw', code: 'REQUIRED' });
    if (s.engineCc !== null) e.push({ field: 'engineCc', code: 'INVALID_VALUE' });
  }
  const cc = s.engineCc ?? 0;
  const kw = s.motorPowerKw ?? 0;
  if (s.vehicleType === 'CAR' && s.seatingCapacity > 8) e.push({ field: 'seatingCapacity', code: 'OUT_OF_RANGE' });
  if (s.vehicleType === 'MOPED' && (cc > 50 || kw > 4)) e.push({ field: s.energySource === 'GASOLINE' ? 'engineCc' : 'motorPowerKw', code: 'OUT_OF_RANGE' });
  if (s.vehicleType === 'MOTORCYCLE' && !(cc > 50 || kw > 4)) e.push({ field: s.energySource === 'GASOLINE' ? 'engineCc' : 'motorPowerKw', code: 'OUT_OF_RANGE' });
  return e;
}

@Injectable()
export class ModelsService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly audit: AuditService, private readonly prices: PricesService) {}

  private async views(rows: VehicleModel[], tx: Tx = this.db.client): Promise<VehicleModelView[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const license = await tx.$queryRaw<{ model_id: string; required_license_class: string }[]>`SELECT model_id, required_license_class FROM v_vehicle_model_license WHERE model_id = ANY(${ids}::uuid[])`;
    const rates = await this.prices.currentRates(ids, tx);
    return rows.map((r) => {
      const rate = rates.get(r.id);
      return {
        id: r.id, brand: r.brand, modelName: r.model_name, modelYear: r.model_year, vehicleType: r.vehicle_type, energySource: r.energy_source,
        seatingCapacity: r.seating_capacity, engineCc: r.engine_cc, motorPowerKw: r.motor_power_kw === null ? null : Number(r.motor_power_kw),
        requiredLicenseClass: license.find((l) => l.model_id === r.id)?.required_license_class ?? 'NONE',
        dailyRate: rate?.dailyRate ?? null, hourlyRate: rate?.hourlyRate ?? null, depositAmount: rate?.depositAmount ?? null,
        version: r.version, etag: etagOf(r.version),
      };
    });
  }

  async list(query: { vehicleType?: string; energySource?: string; branchId?: string }) {
    const rows = await this.db.client.vehicleModel.findMany({
      where: {
        ...(query.vehicleType && { vehicle_type: query.vehicleType as VehicleType }),
        ...(query.energySource && { energy_source: query.energySource as EnergySource }),
        ...(query.branchId && { vehicles: { some: { managing_branch_id: query.branchId } } }),
      },
      orderBy: [{ brand: 'asc' }, { model_name: 'asc' }],
    });
    const items = await this.views(rows);
    return { items, meta: { total: items.length } };
  }

  async get(id: string): Promise<VehicleModelView> {
    const row = await this.db.client.vehicleModel.findUnique({ where: { id } });
    if (!row) throw problems.notFound('Không có mẫu xe');
    return (await this.views([row]))[0]!;
  }

  private async assertUnique(tx: Tx, brand: string, name: string, year: number, exceptId?: string): Promise<void> {
    const dup = await tx.vehicleModel.findFirst({ where: { brand: { equals: brand, mode: 'insensitive' }, model_name: { equals: name, mode: 'insensitive' }, model_year: year, ...(exceptId && { NOT: { id: exceptId } }) }, select: { id: true } });
    if (dup) throw problems.conflict('MODEL_ALREADY_EXISTS', 'Mẫu xe đã có');
  }

  async create(dto: CreateModelDto): Promise<VehicleModelView> {
    const spec: Spec = { vehicleType: dto.vehicleType, energySource: dto.energySource, seatingCapacity: dto.seatingCapacity, engineCc: dto.engineCc ?? null, motorPowerKw: dto.motorPowerKw ?? null };
    const errors = specErrors(spec);
    const prices = ['dailyRate', 'hourlyRate', 'depositAmount'] as const;
    if (prices.some((f) => dto[f] !== undefined)) errors.push(...prices.filter((f) => dto[f] === undefined).map((field) => ({ field, code: 'REQUIRED' })));
    if (errors.length > 0) throw problems.validation(errors);
    return this.db.run(async (tx) => {
      await this.assertUnique(tx, dto.brand.trim(), dto.modelName.trim(), dto.modelYear);
      const row = await tx.vehicleModel.create({
        data: { brand: dto.brand.trim(), model_name: dto.modelName.trim(), model_year: dto.modelYear, vehicle_type: spec.vehicleType, energy_source: spec.energySource, seating_capacity: spec.seatingCapacity, engine_cc: spec.engineCc, motor_power_kw: spec.motorPowerKw },
      });
      if (dto.dailyRate !== undefined && dto.hourlyRate !== undefined && dto.depositAmount !== undefined) {
        await this.prices.insertRates(tx, row.id, { dailyRate: dto.dailyRate, hourlyRate: dto.hourlyRate, depositAmount: dto.depositAmount }, this.clock.now());
      }
      await this.audit.record({ action: 'CREATE', entityType: 'VehicleModel', entityId: row.id, entityVersion: 1 });
      return (await this.views([row], tx))[0]!;
    });
  }

  async update(id: string, dto: UpdateModelDto, ifMatch: string | undefined): Promise<VehicleModelView> {
    return this.db.run(async (tx) => {
      await tx.$queryRaw`SELECT id FROM vehicle_model WHERE id = ${id}::uuid FOR UPDATE`;
      const cur = await tx.vehicleModel.findUnique({ where: { id } });
      if (!cur) throw problems.notFound('Không có mẫu xe');
      assertIfMatch(ifMatch, cur.version);
      const next = {
        brand: dto.brand?.trim() ?? cur.brand, modelName: dto.modelName?.trim() ?? cur.model_name, modelYear: dto.modelYear ?? cur.model_year,
        spec: { vehicleType: cur.vehicle_type, energySource: cur.energy_source, seatingCapacity: dto.seatingCapacity ?? cur.seating_capacity, engineCc: dto.engineCc ?? cur.engine_cc, motorPowerKw: dto.motorPowerKw ?? (cur.motor_power_kw === null ? null : Number(cur.motor_power_kw)) } satisfies Spec,
      };
      const errors = specErrors(next.spec);
      if (errors.length > 0) throw problems.validation(errors);
      await this.assertUnique(tx, next.brand, next.modelName, next.modelYear, id);
      const row = await tx.vehicleModel.update({
        where: { id },
        data: { brand: next.brand, model_name: next.modelName, model_year: next.modelYear, seating_capacity: next.spec.seatingCapacity, engine_cc: next.spec.engineCc, motor_power_kw: next.spec.motorPowerKw, version: { increment: 1 } },
      });
      await this.audit.record({ action: 'UPDATE', entityType: 'VehicleModel', entityId: id, entityVersion: row.version });
      return (await this.views([row], tx))[0]!;
    });
  }
}
