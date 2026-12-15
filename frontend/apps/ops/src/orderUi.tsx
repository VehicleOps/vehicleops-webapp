import { depositPresentation, formatDateTime, formatMoney, statusPresentation } from '@vehicleops/domain';
import { StatusBadge } from '@vehicleops/ui';
import { RiskScore } from './RiskScore';
import type { Order } from './types';
import { vehicleText } from './vehicleText';

/** Thông tin đầu trang chi tiết đơn, dùng lại ở các bước giao xe. `showRisk` chỉ bật ở TN-04. */
export function OrderSummary({ order, showRisk = false }: { order: Order; showRisk?: boolean }) {
  const status = statusPresentation('RentalOrder', order.status);
  const deposit = order.deposit ? depositPresentation(order.deposit, order.pendingCashRefund) : null;
  return (
    <section className="card stack" aria-label="Thông tin đơn">
      <div className="row row--between">
        <h2 className="text-h2" style={{ margin: 0 }}>Đơn {order.id}</h2>
        <StatusBadge tone={status.tone} label={status.label} />
      </div>
      <dl className="kv">
        <dt>Khách</dt>
        <dd>
          {order.customerName ?? order.customerId}
          {order.customerPhone ? <> · <a href={`tel:${order.customerPhone}`} className="link">{order.customerPhone}</a></> : null}
        </dd>
        {showRisk && order.customerRisk !== undefined ? <><dt>Rủi ro</dt><dd><RiskScore risk={order.customerRisk} /></dd></> : null}
        <dt>Xe</dt><dd>{order.vehicle ? vehicleText({ vehiclePlate: order.vehicle.plate, modelName: order.vehicle.modelName }) : 'Chưa gán xe'}</dd>
        <dt>Nhận xe</dt><dd>{formatDateTime(order.pickupAt)}</dd>
        <dt>Trả xe</dt><dd>{formatDateTime(order.returnAt)}</dd>
        {order.priceSnapshot ? <>
        <dt>Tiền thuê</dt><dd>{formatMoney(order.priceSnapshot.rentalAmount)}</dd>
        <dt>Tiền cọc</dt>
        <dd>
          {formatMoney(order.priceSnapshot.depositAmount)}{' '}
          {deposit ? <StatusBadge tone={deposit.tone} label={deposit.label} /> : null}
        </dd>
        </> : <><dt>Giá thuê</dt><dd>Chưa chốt giá</dd></>}
        {order.pendingCashRefund ? <><dt>Cọc chờ hoàn</dt><dd>{formatMoney(order.pendingCashRefund)}</dd></> : null}
        {order.rentalFeeDue ? <><dt>Tiền thuê còn phải thu</dt><dd>{formatMoney(order.rentalFeeDue)}</dd></> : null}
      </dl>
    </section>
  );
}
