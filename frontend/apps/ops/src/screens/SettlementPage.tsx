import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { activeHoldback, depositPresentation, formatDateTime, formatMoney } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { ErrorBanner } from '../ErrorBanner';
import { useOrder } from '../queries';
import type { DepositDetail, Settlement } from '../types';
import { RefundPanel } from './RefundPanel';

/**
 * TN-08b/c/d Quyết toán cọc. Quyết toán do hệ thống tự làm khi biên bản nhận lại được khách xác nhận,
 * nên màn chỉ hiện bảng kết quả (không có lệnh xác nhận) rồi dẫn sang bước kế: thu công nợ hoặc kiểm tra sẵn sàng.
 */
export function SettlementPage() {
  const { id = '' } = useParams();
  const order = useOrder(id);
  const settlement = useQuery({
    queryKey: ['orders', id, 'settlement'],
    queryFn: async () => (await internalApi.get<Settlement | DepositDetail>(`/rental-orders/${id}/deposit`)).data,
  });
  if (order.isPending || settlement.isPending) return <SkeletonList rows={4} />;
  if (order.isError || settlement.isError) {
    return <ErrorBanner error={order.error ?? settlement.error} onRetry={() => { void order.refetch(); void settlement.refetch(); }} />;
  }
  const o = order.data.order;
  const data = settlement.data;
  const deposit = 'deposit' in data ? data.deposit : data;
  const lateFee = 'deposit' in data ? data.lateFee : o.lateFee;
  const pendingCashRefund = 'deposit' in data ? undefined : data.pendingCashRefund;
  const { deductions } = data;
  const settled = o.status !== 'RETURNED' && o.status !== 'IN_PROGRESS' && o.status !== 'OVERDUE';
  const status = deposit ? depositPresentation(deposit, pendingCashRefund) : null;
  const debt = deposit?.debtAmount ?? 0;
  const holdback = deposit ? activeHoldback(deposit) : 0;

  return (
    <div className="stack">
      <Link to={`/don/${id}`} className="link">← Đơn {id}</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Quyết toán cọc</h1>
      {!settled || !deposit ? (
        <Banner tone="waiting">Chưa quyết toán: biên bản nhận lại cần được khách xác nhận trước.</Banner>
      ) : (
        <>
          <section className="card stack" aria-label="Bảng quyết toán">
            <div className="row row--between">
              <h2 className="text-h2" style={{ margin: 0 }}>Đơn {id}</h2>
              {status ? <StatusBadge tone={status.tone} label={status.label} /> : null}
            </div>
            <dl className="kv">
              <dt>Tiền cọc ban đầu</dt><dd>{formatMoney(deposit.amount)}</dd>
              {lateFee > 0 ? <><dt>Phí trả xe trễ</dt><dd>{formatMoney(lateFee)}</dd></> : null}
              {deductions.filter((d) => d.kind !== 'LATE_FEE').map((d) => (
                <div key={d.id} style={{ display: 'contents' }}><dt>{d.kind === 'RENTAL' ? 'Tiền thuê đã trả' : d.reason ?? (d.kind === 'INCIDENT' ? 'Phí sự cố' : d.kind === 'EXTENSION' ? 'Phí gia hạn' : 'Phí phát sinh')}</dt><dd>{formatMoney(d.amount)}</dd></div>
              ))}
              <dt>Đã khấu trừ từ cọc</dt><dd>{formatMoney(deposit.deductedAmount ?? 0)}</dd>
              {holdback > 0 ? <><dt>Giữ cọc dự phòng</dt><dd>{formatMoney(holdback)}{deposit.holdbackUntil ? ` đến ${formatDateTime(deposit.holdbackUntil)}` : ''}</dd></> : null}
              {deposit.status === 'REFUNDED' && pendingCashRefund !== undefined ? <><dt>Còn giữ dự phòng</dt><dd>{formatMoney(holdback)}</dd><dt>Chờ chi tại quầy</dt><dd>{formatMoney(pendingCashRefund)}</dd></> : null}
              {deposit.awaitingIncident ? <><dt>Sự cố</dt><dd>Đang chờ xử lý sự cố</dd></> : null}
              <dt>{pendingCashRefund === undefined ? 'Hoàn lại cho khách' : 'Đã hoàn cho khách'}</dt><dd><strong>{formatMoney(deposit.refundAmount)}</strong></dd>
              {debt > 0 ? <><dt>Khách còn thiếu</dt><dd><strong>{formatMoney(debt)}</strong></dd></> : null}
            </dl>
          </section>
          {holdback > 0 ? (
            <Banner tone="info">{deposit.awaitingIncident ? 'Phần cọc này đang được giữ để chờ kết quả xử lý sự cố.' : 'Một phần cọc được giữ dự phòng cho vi phạm giao thông hoặc khoản phát sinh phát hiện sau; phần này hoàn khi hết thời gian giữ.'}</Banner>
          ) : null}
          {deductions.filter((d) => d.status === 'PENDING' && d.kind !== 'RENTAL').map((d) => (
            <Link key={d.id} className="btn btn--secondary btn--md" to={'/don/' + id + '/thu-tien?muc=phi&phi=' + d.id}>
              Thu {d.kind === 'LATE_FEE' ? 'phí trả trễ' : 'phí phát sinh'} · {formatMoney(d.amount)}
            </Link>
          ))}
          <RefundPanel orderId={id} pendingCashRefund={pendingCashRefund} />
          {debt > 0 ? <Banner tone="attention">Khách còn thiếu {formatMoney(debt)} sau khi khấu trừ. Thu phần thiếu tại quầy hoặc ghi nhận sau.</Banner> : pendingCashRefund === undefined ? (deposit.refundAmount > 0 ? <Banner tone="good">Đã quyết toán, chờ hoàn tiền cho khách.</Banner> : null) : pendingCashRefund > 0 ? <Banner tone="waiting">Chờ hoàn cọc tại quầy · {formatMoney(pendingCashRefund)}</Banner> : null}
        </>
      )}
      <BottomActionBar>
        {debt > 0 ? <Link to={`/don/${id}/thu-tien?muc=cong-no`} className="btn btn--primary btn--lg">Thu tiền tại quầy</Link> : null}
        {settled && o.vehicleId ? <Link to={`/xe/${o.vehicleId}/san-sang`} className={`btn ${debt > 0 ? 'btn--secondary' : 'btn--primary'} btn--lg`}>Kiểm tra sẵn sàng</Link> : null}
        <Link to="/viec-hom-nay" className="btn btn--secondary btn--lg">Về việc hôm nay</Link>
      </BottomActionBar>
    </div>
  );
}
