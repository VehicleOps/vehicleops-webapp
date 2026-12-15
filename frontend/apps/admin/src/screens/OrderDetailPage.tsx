import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { activeHoldback, depositPresentation, formatDateTime, formatMoney, formatRentalDuration, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, ConfirmDialog, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { useBranches, useOnlineNow } from '../lib';
import type { OrderRow, TimelineItem, ListResponse } from '../types';
import { OrderApprovalPane } from './OrderApprovalPane';
import { RefundSection } from './RefundSection';

function VehicleRecovery({ vehicleId }: { vehicleId: string }) {
  const online = useOnlineNow();
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const vehicle = useQuery({
    queryKey: ['vehicles', vehicleId, 'recovery'],
    queryFn: () => internalApi.get<{ status: string; plate: string }>('/vehicles/' + vehicleId),
  });
  const recover = useMutation({
    mutationFn: (ifMatch: string) => internalApi.post('/vehicles/' + vehicleId + '/recover', { ifMatch }),
    onSettled: () => setConfirm(false),
    onSuccess: () => client.invalidateQueries({ queryKey: ['vehicles', vehicleId] }),
  });
  if (vehicle.isError) return <ErrorBanner error={vehicle.error} onRetry={() => void vehicle.refetch()} />;
  if (!vehicle.data || vehicle.data.data.status !== 'OUT_OF_SERVICE') return null;
  if (recover.isSuccess) return <Banner tone="good">Đã xác nhận thu hồi. Nhân viên có thể nhận lại xe tại quầy.</Banner>;
  const { data, etag } = vehicle.data;
  return (
    <>
      <ErrorBanner error={recover.error} onReload={() => void vehicle.refetch()} />
      <Button kind="secondary" disabled={!online || !etag} onClick={() => setConfirm(true)}>Xác nhận thu hồi xe</Button>
      {confirm ? (
        <ConfirmDialog title="Đã thu hồi xe?" confirmLabel="Đã thu hồi" pending={recover.isPending}
          onConfirm={() => { if (etag && online) recover.mutate(etag); }} onCancel={() => setConfirm(false)}>
          Chỉ xác nhận khi cơ sở đã nhận được xe {data.plate}. Thời điểm xác nhận được dùng để tính phí trễ.
        </ConfirmDialog>
      ) : null}
    </>
  );
}

/** QT-15 Chi tiết đơn thuê: chỉ đọc, kèm tiền và dòng thời gian. Đổi xe, hủy mở ở QT-14. */
export function OrderDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const branches = useBranches();
  const order = useQuery({ queryKey: ['rental-orders', id, 'detail'], queryFn: async () => (await internalApi.get<OrderRow>(`/rental-orders/${id}`, { cache: 'no-store' })).data });
  const timeline = useQuery({
    queryKey: ['rental-orders', id, 'timeline'],
    enabled: !!order.data && order.data.rentalFeeDue === undefined,
    queryFn: async () => {
      const data = (await internalApi.get<ListResponse<TimelineItem> | TimelineItem[]>(`/rental-orders/${id}/timeline`)).data;
      return Array.isArray(data) ? data : data.items;
    },
  });
  if (order.isPending) return <SkeletonList rows={5} />;
  if (order.isError) return <ErrorBanner error={order.error} onReload={() => void order.refetch()} onRetry={() => void order.refetch()} />;
  const o = order.data;
  const st = statusPresentation('RentalOrder', o.status);
  const dep = o.deposit ? depositPresentation(o.deposit, o.pendingCashRefund) : null;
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
      {o.status === 'PENDING_APPROVAL' && o.allowedActions?.includes('approve') ? <OrderApprovalPane key={id} orderId={id} nextTo="/don" /> : <>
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
          {o.priceSnapshot ? <>
          <dt>Giá thuê mỗi ngày</dt><dd>{formatMoney(o.priceSnapshot.dailyRate)}</dd>
          <dt>Tiền thuê ({formatRentalDuration(o.priceSnapshot.days, o.priceSnapshot.extraHours)})</dt><dd>{formatMoney(o.priceSnapshot.rentalAmount)}</dd>
          <dt>Tiền cọc</dt><dd>{formatMoney(o.priceSnapshot.depositAmount)}</dd>
          </> : <><dt>Giá thuê</dt><dd>Chưa chốt giá</dd></>}
          {o.pendingCashRefund ? <><dt>Cọc chờ hoàn</dt><dd>{formatMoney(o.pendingCashRefund)}</dd></> : null}
          {o.pendingRentalRefund ? <><dt>Chờ hoàn tiền thuê tại quầy</dt><dd>{formatMoney(o.pendingRentalRefund)}</dd></> : null}
          {o.lateFee ? <><dt>Phí trả xe trễ</dt><dd>{formatMoney(o.lateFee)}</dd></> : null}
          {o.deposit && dep ? (
            <>
              <dt>Trạng thái cọc</dt><dd><StatusBadge tone={dep.tone} label={dep.label} /></dd>
              {o.deposit.deductedAmount ? <><dt>Đã khấu trừ</dt><dd>{formatMoney(o.deposit.deductedAmount)}</dd></> : null}
              {activeHoldback(o.deposit) > 0 ? <><dt>Giữ cọc dự phòng</dt><dd>{formatMoney(o.deposit.holdbackAmount)}</dd></> : null}
              {o.deposit.debtAmount ? <><dt>Khách còn nợ</dt><dd>{formatMoney(o.deposit.debtAmount)}</dd></> : null}
              {o.deposit.refundAmount ? <><dt>{o.pendingCashRefund === undefined ? 'Hoàn lại' : 'Đã hoàn cho khách'}</dt><dd>{formatMoney(o.deposit.refundAmount)}</dd></> : null}
            </>
          ) : null}
        </dl>
      </section>
      {o.vehicleId && o.rentalFeeDue !== undefined && ['IN_PROGRESS', 'OVERDUE'].includes(o.status) ? <VehicleRecovery key={o.vehicleId} vehicleId={o.vehicleId} /> : null}
      <RefundSection orderId={id} />
      {o.rentalFeeDue === undefined ? <section className="card stack" aria-label="Dòng thời gian">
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
      </section> : null}
      </>}
    </div>
  );
}
