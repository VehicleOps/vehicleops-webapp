import { Link, useLocation, useParams } from 'react-router';
import { Ban, Undo2 } from 'lucide-react';
import { EmptyState } from '@vehicleops/ui';
import { useOrder } from '../queries';

/** KH-11d đã hủy, hoàn tiền chờ xác nhận; KH-11e đã hủy, không phát sinh hoàn tiền. */
export function CancelResultPage() {
  const { id = '' } = useParams();
  const fromState = (useLocation().state as { refund?: boolean } | null)?.refund;
  const order = useOrder(id);
  const refund = fromState ?? ((order.data?.order.deposit?.refundAmount ?? 0) > 0);
  const action = <Link to="/tim-xe" className="btn btn--primary btn--md">Tìm xe</Link>;
  return refund ? (
    <EmptyState icon={Undo2} title="Đã hủy đơn" body="Tiền cọc được hoàn khi cổng thanh toán xác nhận. Bạn sẽ nhận thông báo khi hoàn tất." action={action} />
  ) : (
    <EmptyState icon={Ban} title="Đã hủy đơn" body="Đơn chưa đặt cọc nên không phát sinh hoàn tiền." action={action} />
  );
}
