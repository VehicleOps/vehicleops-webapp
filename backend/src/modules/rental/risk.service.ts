import { Injectable } from '@nestjs/common';
import { Database } from '../../platform/database';
import { bonusMalus, type RatedRental } from './risk';

@Injectable()
export class RiskService {
  constructor(private readonly db: Database) {}

  // Sự cố quy trách nhiệm = sự cố đã đóng có khoản phí INCIDENT lớn hơn 0 trên đơn của khách, gồm cả vi phạm giao thông
  // (D-36); tính vào lượt của đơn đó, không theo ngày đóng. Đơn chưa xong nhưng đã có sự cố xếp cuối.
  async score(customerId: string): Promise<number | null> {
    const rentals = await this.db.client.$queryRaw<RatedRental[]>`
      SELECT count(DISTINCT i.id)::int AS "liableIncidents"
        FROM rental_order ro
        LEFT JOIN order_charge c ON c.rental_order_id = ro.id AND c.charge_type = 'INCIDENT' AND c.amount > 0
        LEFT JOIN incident i ON i.id = c.incident_id AND i.status = 'CLOSED'
       WHERE ro.customer_id = ${customerId}::uuid
       GROUP BY ro.id
      HAVING ro.status IN ('RETURNED', 'OPERATIONALLY_CLOSED', 'SETTLED') OR count(i.id) > 0
       ORDER BY ro.actual_return_at NULLS LAST, ro.pickup_at, ro.id`;
    return bonusMalus(rentals);
  }
}
