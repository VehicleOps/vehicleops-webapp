// D-42: tiền thuê và phí trễ cùng là khoản `OTHER`; khoản tạo trước khi giao xe là tiền thuê.
export const isRentalCharge = (charge: { charge_type: string; created_at: Date }, actualPickupAt: Date | null): boolean =>
  charge.charge_type === 'OTHER' && (actualPickupAt === null || charge.created_at < actualPickupAt);

export const rentalFeeOf = (snapshot: { rental_amount: unknown; one_way_fee: unknown }): number => Number(snapshot.rental_amount) + Number(snapshot.one_way_fee);

// Số còn phải thu trước khi giao xe; đơn không còn chờ giao thì không còn gì để thu.
export function rentalFeeDue(order: { status: string; actual_pickup_at: Date | null; price_snapshot: { rental_amount: unknown; one_way_fee: unknown } | null; order_charges: { charge_type: string; created_at: Date }[] }): number {
  if (order.status !== 'CONFIRMED' || !order.price_snapshot) return 0;
  return order.order_charges.some((c) => isRentalCharge(c, order.actual_pickup_at)) ? 0 : rentalFeeOf(order.price_snapshot);
}

// Khoản tiền thuê của đơn đã hủy mà khách chưa nhận lại tại quầy (D-45, ROM hủy khi khách vắng mặt).
export const REFUND_PENDING = 'REFUND_PENDING';
export const pendingRentalRefund = (charges: { charge_type: string; created_at: Date; status: string; amount: unknown }[], actualPickupAt: Date | null): number =>
  charges.filter((c) => isRentalCharge(c, actualPickupAt) && c.status === REFUND_PENDING).reduce((sum, c) => sum + Number(c.amount), 0);

// Khoản tiền thuê đã thu và chưa hoàn.
export const paidRental = <T extends { charge_type: string; created_at: Date; status: string }>(charges: T[], actualPickupAt: Date | null): T | undefined =>
  charges.find((c) => isRentalCharge(c, actualPickupAt) && c.status === 'PAID');

