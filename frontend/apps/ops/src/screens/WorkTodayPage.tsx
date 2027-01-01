import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { Link } from 'react-router';
import { ClipboardCheck } from 'lucide-react';
import { formatDateTime, incidentDescription, incidentTypeLabel, statusPresentation } from '@vehicleops/domain';
import { Banner, Button, EmptyState, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { StaleNotice } from '../StaleNotice';
import { useNow } from '../lib';
import { useWorkQueue } from '../queries';
import type { ListResponse, Order, WorkOrderItem } from '../types';
import { vehicleText } from '../vehicleText';
import { PlateCell, VehicleLine } from '../PlateCell';

const HOUR = 3_600_000;

function OrderRow({ item }: { item: WorkOrderItem }) {
  const status = statusPresentation('RentalOrder', item.status);
  return (
    <li>
      <Link to={`/don/${item.rentalOrderId}`} className="work-row">
        <PlateCell vehicle={item} />
        <span>
          <span className="text-title">{item.rentalOrderId}{item.customerName ? ` · ${item.customerName}` : ''}</span>
          <VehicleLine vehicle={item} className="text-small text-muted work-row__line" />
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

function Group({ title, count, late = false, children }: { title: string; count: number; late?: boolean; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <section className="stack" style={{ gap: 'var(--space-2)' }} aria-label={title}>
      <h2 className="text-h2" style={{ margin: 0 }}>{title} <span className="text-muted">({count})</span></h2>
      <ul className={`work-list${late ? ' work-list--late' : ''}`}>{children}</ul>
    </section>
  );
}

function DepositSearch({ branchIds }: { branchIds: string[] }) {
  const [term, setTerm] = useState('');
  const keyword = term.trim();
  const canSearch = keyword.length >= 3;
  const now = useNow(1000);
  const pageSize = 20;
  const search = useMutation({
    mutationFn: async (page: number) => (await internalApi.get<ListResponse<Order>>('/rental-orders', {
      query: { q: keyword, status: 'CONFIRMED', page, pageSize },
    })).data,
  });
  const page = search.variables ?? 1;
  // Danh sách đơn cũng gồm đơn chỉ trả xe tại đây. Chỉ chi nhánh nhận xe được thu cọc.
  const orders = search.data?.items.filter((o) => branchIds.includes(o.pickupBranchId) && o.status === 'CONFIRMED'
    && o.deposit?.status === 'PENDING' && (!o.holdExpiresAt || Date.parse(o.holdExpiresAt) > now)) ?? [];
  const more = page * pageSize < (search.data?.meta?.total ?? 0);
  return (
    <section className="card stack" aria-label="Tìm đơn chờ thu cọc">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (canSearch && !search.isPending) search.mutate(1); }}>
        <TextInput label="Số điện thoại, tên khách hoặc biển số" maxLength={60} value={term}
          hint="Nhập ít nhất 3 ký tự. Nên dùng số điện thoại của khách. Chỉ tìm được theo biển số khi đơn đã gán xe."
          onChange={(e) => { setTerm(e.target.value); search.reset(); }} />
        <Button type="submit" kind="secondary" disabled={!canSearch || search.isPending}>Tìm đơn chờ thu cọc</Button>
      </form>
      {search.isError ? <Banner tone="warning">Không tải được đơn. Vui lòng tìm lại.</Banner> : null}
      {search.isSuccess && !orders.length ? <p>{more || page > 1 ? 'Trang này không có đơn chờ cọc.' : 'Không tìm thấy đơn chờ cọc tại chi nhánh.'}</p> : null}
      {orders.map((order) => (
        <Link key={order.id} className="work-row" state="deposit-search" to={`/don/${order.id}/thu-tien`}>
          <span>
            <span className="text-title">Thu cọc · {order.id}</span>
            <span className="work-row__line">{order.vehicle?.plate ? `${order.vehicle.plate} · ` : ''}Nhận {formatDateTime(order.pickupAt)}</span>
            {order.holdExpiresAt ? <span className="work-row__line">Hạn cọc {formatDateTime(order.holdExpiresAt)}</span> : null}
          </span>
        </Link>
      ))}
      {search.isSuccess && (page > 1 || more) ? (
        <div className="row row--between">
          <Button kind="secondary" disabled={page === 1} onClick={() => search.mutate(page - 1)}>Trang trước</Button>
          <span>Trang {page}</span>
          <Button kind="secondary" disabled={!more} onClick={() => search.mutate(page + 1)}>Trang sau</Button>
        </div>
      ) : null}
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

  return (
    <div className="stack">
      <StaleNotice updatedAt={query.dataUpdatedAt} />
      <div className="work-layout">
        <div className="work-layout__tool"><DepositSearch branchIds={q.branchIds} /></div>
        <div className="stack work-layout__list">
          {total === 0 ? <EmptyState icon={ClipboardCheck} title="Chưa có việc nào" body="Việc giao xe, nhận lại, sự cố và bảo dưỡng của chi nhánh sẽ hiện ở đây." /> : null}
          <Group title="Chờ hoàn tiền tại quầy" count={refunds.length}>{refunds.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
          <Group title="Quyết toán cọc" count={settlements.length}>{settlements.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
          <Group title="Giao xe" count={q.pickups.length}>{q.pickups.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
          <Group title="Nhận lại" count={q.returns.length}>{q.returns.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
          <Group title="Quá hạn" count={q.overdue.length} late>{q.overdue.map((i) => <OrderRow key={i.rentalOrderId} item={i} />)}</Group>
          <Group title="Kiểm tra sẵn sàng" count={q.readinessChecks.length}>
            {q.readinessChecks.map((v) => (
              <li key={v.vehicleId}>
                <Link to={`/xe/${v.vehicleId}/san-sang`} className="work-row">
                  <PlateCell vehicle={v} />
                  <span>
                    {v.vehiclePlate ? <><span className="sr-only">{vehicleText(v)}</span><span className="text-title" aria-hidden="true">{v.modelName}</span></> : <span className="text-title">{vehicleText(v)}</span>}
                  </span>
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
                    {i.vehiclePlate ? <PlateCell vehicle={i} /> : <span className="work-row__plate" />}
                    <span>
                      <span className="text-title">{i.incidentId} · {incidentTypeLabel(i.type)}</span>
                      {i.description ? <span className="work-row__line work-row__clip">{incidentDescription(i.description)}</span> : null}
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
                  <PlateCell vehicle={m} />
                  <span>
                    <span className="text-title">{m.maintenanceOrderId}</span>
                    {m.reason ? <span className="work-row__line work-row__clip">{m.reason}</span> : null}
                    <VehicleLine vehicle={m} suffix={m.assignedToMe ? ' · Giao cho bạn' : ''} className="text-small text-muted work-row__line" />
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
                  {a.vehiclePlate ? <PlateCell vehicle={a} /> : <span className="work-row__plate" />}
                  <span>
                    <span className="text-title">{a.incidentId}</span>
                    {a.description ? <span className="work-row__line work-row__clip">{incidentDescription(a.description)}</span> : null}
                    {a.vehiclePlate ? <VehicleLine vehicle={a} className="text-small text-muted work-row__line" /> : null}
                  </span>
                  <StatusBadge tone="active" label="Cần thực hiện" />
                </Link>
              </li>
            ))}
          </Group>
        </div>
      </div>
    </div>
  );
}
