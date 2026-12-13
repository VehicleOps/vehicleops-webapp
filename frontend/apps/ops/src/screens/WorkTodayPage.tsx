import { Link } from 'react-router';
import { ClipboardCheck } from 'lucide-react';
import { formatDateTime, incidentTypeLabel, statusPresentation } from '@vehicleops/domain';
import { Banner, Button, EmptyState, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { StaleNotice } from '../StaleNotice';
import { useNow } from '../lib';
import { useWorkQueue } from '../queries';
import type { WorkOrderItem } from '../types';
import { vehicleText } from '../vehicleText';

const HOUR = 3_600_000;

function OrderRow({ item }: { item: WorkOrderItem }) {
  const status = statusPresentation('RentalOrder', item.status);
  return (
    <li>
      <Link to={`/don/${item.rentalOrderId}`} className="work-row">
        <span>
          <span className="text-title">{item.rentalOrderId}{item.customerName ? ` · ${item.customerName}` : ''}</span>
          <span className="text-small text-muted work-row__line">{vehicleText(item)}</span>
          <span className="text-small text-muted work-row__line">Nhận {formatDateTime(item.pickupAt)} · Trả {formatDateTime(item.returnAt)}</span>
        </span>
        <StatusBadge tone={status.tone} label={status.label} />
      </Link>
    </li>
  );
}

/** Mục "Mới lập" hiện thời điểm lập và người lập (góp ý của giảng viên, AC-12). */
function createdLine(createdAt: string | undefined, by: string | null | undefined): string | null {
  if (!createdAt) return null;
  return `Lập ${formatDateTime(createdAt)}${by ? ` · Người lập: ${by}` : ''}`;
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <section className="stack" style={{ gap: 'var(--space-2)' }} aria-label={title}>
      <h2 className="text-h2" style={{ margin: 0 }}>{title} <span className="text-muted">({count})</span></h2>
      <ul className="work-list">{children}</ul>
    </section>
  );
}

/** TN-01 Việc hôm nay: nhóm theo loại việc để NVVH chọn việc tiếp theo. */
export function WorkTodayPage() {
  const query = useWorkQueue();
  const now = useNow();
  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }
  const q = query.data;
  const refunds = q.refunds ?? [];
  const settlements = q.settlements ?? [];
  const total = refunds.length + settlements.length + q.pickups.length + q.returns.length + q.overdue.length + q.readinessChecks.length + q.incidentsToVerify.length + q.maintenanceOrders.length + q.incidentActions.length;
  if (total === 0) return <EmptyState icon={ClipboardCheck} title="Chưa có việc nào" body="Việc giao xe, nhận lại, sự cố và bảo dưỡng của chi nhánh sẽ hiện ở đây." />;

  return (
    <div className="stack">
      <StaleNotice updatedAt={query.dataUpdatedAt} />
      <Group title="Chờ hoàn tiền tại quầy" count={refunds.length}>{refunds.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
      <Group title="Quyết toán cọc" count={settlements.length}>{settlements.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
      <Group title="Giao xe" count={q.pickups.length}>{q.pickups.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
      <Group title="Nhận lại" count={q.returns.length}>{q.returns.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
      <Group title="Quá hạn" count={q.overdue.length}>{q.overdue.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
      <Group title="Kiểm tra sẵn sàng" count={q.readinessChecks.length}>
        {q.readinessChecks.map((v) => (
          <li key={v.vehicleId}>
            <Link to={`/xe/${v.vehicleId}/san-sang`} className="work-row">
              <span className="text-title">{vehicleText(v)}</span>
              <StatusBadge tone="waiting" label="Vệ sinh, kiểm tra sẵn sàng" />
            </Link>
          </li>
        ))}
      </Group>
      <Group title="Sự cố cần xác minh" count={q.incidentsToVerify.length}>
        {q.incidentsToVerify.map((i) => {
          const left = i.verifyDeadlineAt ? new Date(i.verifyDeadlineAt).getTime() - now : null;
          return (
            <li key={i.incidentId}>
              <Link to={`/su-co/${i.incidentId}`} className="work-row">
                <span>
                  <span className="text-title">{i.incidentId} · {incidentTypeLabel(i.type)}</span>
                  {i.description ? <span className="work-row__line work-row__clip">{i.description}</span> : null}
                  {i.vehiclePlate || i.customerName ? (
                    <span className="text-small text-muted work-row__line">{[i.vehiclePlate, i.customerName].filter(Boolean).join(' · ')}</span>
                  ) : null}
                  {createdLine(i.createdAt, i.reportedByName) ? <span className="text-small text-muted work-row__line">{createdLine(i.createdAt, i.reportedByName)}</span> : null}
                  <span className="text-small text-muted work-row__line">
                    {i.verifyDeadlineAt ? `Hạn xác minh ${formatDateTime(i.verifyDeadlineAt)}` : 'Chưa có hạn xác minh'}
                  </span>
                </span>
                {left !== null && left < HOUR ? <StatusBadge tone="attention" label={left < 0 ? 'Quá hạn xác minh' : 'Sắp hết hạn'} /> : <StatusBadge tone="neutral" label="Mới lập" />}
              </Link>
            </li>
          );
        })}
      </Group>
      <Group title="Lệnh bảo dưỡng" count={q.maintenanceOrders.length}>
        {q.maintenanceOrders.map((m) => (
          <li key={m.maintenanceOrderId}>
            <Link to={`/bao-duong/${m.maintenanceOrderId}`} className="work-row">
              <span>
                <span className="text-title">{m.maintenanceOrderId}</span>
                {m.reason ? <span className="work-row__line work-row__clip">{m.reason}</span> : null}
                <span className="text-small text-muted work-row__line">{vehicleText(m)}{m.assignedToMe ? ' · Giao cho bạn' : ''}</span>
                {createdLine(m.createdAt, m.createdByName) ? <span className="text-small text-muted work-row__line">{createdLine(m.createdAt, m.createdByName)}</span> : null}
              </span>
              <StatusBadge tone={m.status === 'OPEN' ? 'neutral' : 'active'} label={m.status === 'OPEN' ? 'Mới lập' : 'Đang sửa nội bộ'} />
            </Link>
          </li>
        ))}
      </Group>
      <Group title="Phương án sự cố cần thực hiện" count={q.incidentActions.length}>
        {q.incidentActions.map((a) => (
          <li key={a.assignmentId}>
            <Link to={`/su-co/${a.incidentId}`} className="work-row">
              <span>
                <span className="text-title">{a.incidentId}</span>
                {a.description ? <span className="work-row__line work-row__clip">{a.description}</span> : null}
                {a.vehiclePlate ? <span className="text-small text-muted work-row__line">{vehicleText(a)}</span> : null}
              </span>
              <StatusBadge tone="active" label="Cần thực hiện" />
            </Link>
          </li>
        ))}
      </Group>
    </div>
  );
}
