import { Link, useParams } from 'react-router';
import { Ban, Undo2 } from 'lucide-react';
import { Button, EmptyState, SkeletonList } from '@vehicleops/ui';
import { formatMoney } from '@vehicleops/domain';
import { isDemoApi } from '../api/client';
import { useOrder } from '../queries';

/** KH-11d đã hủy, hoàn tiền chờ xác nhận; KH-11e đã hủy, không phát sinh hoàn tiền. */
export function CancelResultPage() {
  const { id = '' } = useParams();
  const order = useOrder(id);
  if (order.isPending) return <SkeletonList rows={3} />;
  if (order.isError) return <EmptyState title="Chưa tải được thông tin đơn" action={<Button onClick={() => void order.refetch()}>Thử lại</Button>} />;
  const { status, deposit, pendingCashRefund, pendingRentalRefund } = order.data.order;
  const detail = <Link to={`/don/${id}`} className="btn btn--secondary btn--md">Xem chi tiết đơn</Link>;
  if (status !== 'CANCELLED') return <EmptyState title="Đơn chưa hủy" action={detail} />;

  const amounts = [
    pendingCashRefund && `Chờ hoàn cọc tại quầy · ${formatMoney(pendingCashRefund)}`,
    pendingRentalRefund && `Chờ hoàn tiền thuê tại quầy · ${formatMoney(pendingRentalRefund)}`,
  ].filter(Boolean);
  let body = 'Không có khoản tiền nào đang chờ hoàn.';
  if (amounts.length) body = amounts.join('. ');
  else if (deposit?.refundAmount) {
    body = isDemoApi()
      ? 'Tiền cọc được hoàn khi cổng thanh toán xác nhận. Bạn sẽ nhận thông báo khi hoàn tất.'
      : `Đã hoàn cọc · ${formatMoney(deposit.refundAmount)}. Không còn khoản nào chờ chi.`;
  }
  return <EmptyState icon={amounts.length ? Undo2 : Ban} title="Đã hủy đơn" body={body}
    action={<div className="stack">{detail}<Link to="/tim-xe" className="btn btn--primary btn--md">Tìm xe</Link></div>} />;
}
