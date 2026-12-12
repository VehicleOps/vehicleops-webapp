import { Injectable } from '@nestjs/common';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { Clock } from '../../platform/clock';
import { Database } from '../../platform/database';
import { problems } from '../../platform/problem';
import { PricesService } from '../fleet/prices.service';
import { ParametersService } from '../policy/parameters.service';
import { parsePeriod } from './availability.service';
import { rentalCharge } from './pricing';
import type { QuoteDto, QuoteView } from './rental.dto';

@Injectable()
export class QuoteService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly prices: PricesService, private readonly parameters: ParametersService) {}

  async quote(scope: AccessScope, dto: QuoteDto): Promise<QuoteView> {
    const now = this.clock.now();
    const period = parsePeriod({ field: 'pickupAt', value: dto.pickupAt }, { field: 'returnAt', value: dto.returnAt }, now, 'BEFORE_PICKUP');
    const returnBranchId = dto.returnBranchId ?? dto.pickupBranchId;
    const oneWay = returnBranchId !== dto.pickupBranchId;
    const [branches, model] = await Promise.all([
      this.db.client.branch.findMany({ where: { id: { in: [dto.pickupBranchId, returnBranchId] }, is_active: true }, select: { id: true } }),
      this.db.client.vehicleModel.findUnique({ where: { id: dto.vehicleModelId }, select: { id: true } }),
    ]);
    const active = (id: string) => branches.some((b) => b.id === id);
    const errors = [
      ...(active(dto.pickupBranchId) ? [] : [{ field: 'pickupBranchId', code: 'INVALID_VALUE' }]),
      ...(active(returnBranchId) ? [] : [{ field: 'returnBranchId', code: 'INVALID_VALUE' }]),
      ...(model ? [] : [{ field: 'vehicleModelId', code: 'INVALID_VALUE' }]),
    ];
    if (errors.length > 0) throw problems.validation(errors);
    if (scope.audience === 'internal' && !canAccessBranch(scope, dto.pickupBranchId)) throw problems.forbidden('Chi nhánh ngoài phạm vi');

    const rates = (await this.prices.currentRates([dto.vehicleModelId])).get(dto.vehicleModelId);
    if (!rates) throw problems.guardFailed('Mẫu xe chưa có giá', [{ code: 'NOT_ELIGIBLE', target: 'vehicleModelId' }]);
    const inEffect = { model_id: dto.vehicleModelId, effective_from: { lte: now } };
    const [maxExtraHours, holdMinutes, oneWayFee, priceRows, depositRows] = await Promise.all([
      this.parameters.current('M'),
      this.parameters.current('P'),
      // Phụ phí điều chuyển chỉ có khi trả tại chi nhánh khác (BR-S29).
      oneWay ? this.parameters.current('ONE_WAY_FEE') : 0,
      this.db.client.priceList.findMany({ where: inEffect, orderBy: { effective_from: 'desc' }, select: { effective_from: true } }),
      this.db.client.depositRate.count({ where: inEffect }),
    ]);
    const charge = rentalCharge(period.end.getTime() - period.start.getTime(), rates, maxExtraHours);
    return {
      vehicleModelId: dto.vehicleModelId, pickupBranchId: dto.pickupBranchId, returnBranchId,
      pickupAt: period.start.toISOString(), returnAt: period.end.toISOString(),
      days: charge.days, extraHours: charge.extraHours, dailyRate: rates.dailyRate, hourlyRate: rates.hourlyRate,
      rentalAmount: charge.amount, depositAmount: rates.depositAmount, oneWayFee, totalAmount: charge.amount + oneWayFee + rates.depositAmount,
      // Cùng cách định danh bảng giá với GET /price-lists. Phiên bản đếm cả giá thuê và mức cọc đã hiệu lực, để đổi cái nào cũng đổi phiên bản.
      priceListId: priceRows[0]!.effective_from.toISOString(), priceListVersion: priceRows.length + depositRows,
      quotedAt: now.toISOString(), holdMinutes,
    };
  }
}
