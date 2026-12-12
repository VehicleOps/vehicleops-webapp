import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime, formatMoney, formatRentalDuration, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Button, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { useBranches } from '../lib';
import type { OrderRow, TimelineItem, ListResponse } from '../types';
import { RefundSection } from './RefundSection';

/** QT-15 Chi tiết đơn thuê: chỉ đọc, kèm tiền và dòng thời gian. Đổi xe, hủy mở ở QT-14. */
export function OrderDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const branches = useBranches();
  const order = useQuery({ queryKey: ['rental-orders', id], queryFn: async () => (await internalApi.get<OrderRow>(`/rental-orders/${id}`)).data });
  const timeline = useQuery({
    queryKey: ['rental-orders', id, 'timeline'],
    queryFn: async () => {
      const data = (await internalApi.get<ListResponse<TimelineItem> | TimelineItem[]>(`/rental-orders/${id}/timeline`)).data;
      return Array.isArray(data) ? data : data.items;
    },
  });
  if (order.isPending) return <SkeletonList rows={5} />;
  if (order.isError) return <ErrorBanner error={order.error} onReload={() => void order.refetch()} onRetry={() => void order.refetch()} />;
  const o = order.data;
  const st = statusPresentation('RentalOrder', o.status);
  const dep = o.deposit ? statusPresentation('Deposit', o.deposit.status) : null;
  const branch = (b: string) => branches.data?.find((x) => x.id === b)?.name ?? b;
  return (
    <div className="stack">
      <Link to="/don" className="link">← Đơn thuê</Link>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1 className="text-h1" style={{ margin: 0 }}>Đơn {o.id}</h1>
        <div className="row">
          <StatusBadge tone={st.tone} label={st.label} />
          {o.status === 'CONFIRMED' ? <Button kind="secondary" onClick={() => navigate(`/don/${id}/doi-xe`)}>Đổi xe / Hủy</Button> : null}
        </div>
      </div>
      <section className="card stack" aria-label="Thông tin đơn">
        <dl className="kv">
          <dt>Khách</dt><dd>{o.customerName ?? o.customerId}</dd>
          {o.customerPhone ? <><dt>Điện thoại</dt><dd>{o.customerPhone}</dd></> : null}
          <dt>Xe</dt><dd>{o.vehicle ? `${o.vehicle.modelName} · ${o.vehicle.plate}` : 'Chưa gán xe'}</dd>
          <dt>Kênh đặt</dt><dd>{o.channel === 'ONLINE' ? 'Trực tuyến' : 'Tại quầy'}</dd>
          <dt>Chi nhánh nhận</dt><dd>{branch(o.pickupBranchId)}</dd>
          <dt>Chi nhánh trả</dt><dd>{branch(o.returnBranchId)}</dd>
          <dt>Nhận xe</dt><dd>{formatDateTime(o.pickupAt)}</dd>
          <dt>Trả xe</dt><dd>{formatDateTime(o.returnAt)}</dd>
        </dl>
      </section>
      <section className="card stack" aria-label="Tiền và cọc">
        <h2 className="text-h2" style={{ margin: 0 }}>Tiền và cọc</h2>
        <dl className="kv">
          <dt>Giá thuê mỗi ngày</dt><dd>{formatMoney(o.priceSnapshot.dailyRate)}</dd>
          <dt>Tiền thuê ({formatRentalDuration(o.priceSnapshot.days, o.priceSnapshot.extraHours)})</dt><dd>{formatMoney(o.priceSnapshot.rentalAmount)}</dd>
          <dt>Tiền cọc</dt><dd>{formatMoney(o.priceSnapshot.depositAmount)}</dd>
          {o.lateFee ? <><dt>Phí trả xe trễ</dt><dd>{formatMoney(o.lateFee)}</dd></> : null}
          {o.deposit && dep ? (
            <>
              <dt>Trạng thái cọc</dt><dd><StatusBadge tone={dep.tone} label={dep.label} /></dd>
              {o.deposit.deductedAmount ? <><dt>Đã khấu trừ</dt><dd>{formatMoney(o.deposit.deductedAmount)}</dd></> : null}
              {o.deposit.holdbackAmount ? <><dt>Giữ cọc dự phòng</dt><dd>{formatMoney(o.deposit.holdbackAmount)}</dd></> : null}
              {o.deposit.debtAmount ? <><dt>Khách còn nợ</dt><dd>{formatMoney(o.deposit.debtAmount)}</dd></> : null}
              {o.deposit.refundAmount ? <><dt>Hoàn lại</dt><dd>{formatMoney(o.deposit.refundAmount)}</dd></> : null}
            </>
          ) : null}
        </dl>
      </section>
      <RefundSection orderId={id} />
      <section className="card stack" aria-label="Dòng thời gian">
        <h2 className="text-h2" style={{ margin: 0 }}>Dòng thời gian</h2>
        {timeline.isPending ? <SkeletonList rows={3} /> : timeline.isError ? <ErrorBanner error={timeline.error} onRetry={() => void timeline.refetch()} /> : (
          <ol className="timeline">
            {timeline.data.map((t, n) => (
              <li key={`${t.at}-${n}`}>
                <span className="text-body-strong">{t.label ?? 'Cập nhật'}</span>
                <span className="text-small text-muted"> · {formatDateTime(t.at)} · {t.actorName ?? t.actor}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
