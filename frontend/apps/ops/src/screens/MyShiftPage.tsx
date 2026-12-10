import { Fragment, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatDateTime, statusPresentation } from '@vehicleops/domain';
import { useInternalSession } from '@vehicleops/internal-auth';
import { Banner, Button, EmptyState, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { useCurrentHandovers, useWorkQueue } from '../queries';
import type { WorkOrderItem } from '../types';
import { vehicleText } from '../vehicleText';

interface OpenItem { key: string; title: string; summary: string; to: string; badge: { tone: 'neutral' | 'active' | 'waiting' | 'attention'; label: string }; details: [label: string, value: string][] }

/** Dòng mở rộng hiện xe, khách, thời gian và việc tiếp theo (TN-00c). */
function orderItem(o: WorkOrderItem, badge: OpenItem['badge'], next: string): OpenItem {
  return {
    key: o.rentalOrderId, title: `Đơn ${o.rentalOrderId}`, summary: `Trả ${formatDateTime(o.returnAt)}`, to: `/don/${o.rentalOrderId}`, badge,
    details: [['Xe', vehicleText(o)], ...(o.customerName ? [['Khách', o.customerName] as [string, string]] : []), ['Nhận xe', formatDateTime(o.pickupAt)], ['Trả xe', formatDateTime(o.returnAt)], ['Việc tiếp theo', next]],
  };
}

/**
 * TN-00 Ca của tôi: a đầu ca (có bàn giao cần tiếp nhận), b trong ca, c dòng mở rộng tại chỗ.
 * Mỗi lần chỉ mở một dòng (Mục 7.3).
 */
export function MyShiftPage() {
  const { state } = useInternalSession();
  const handovers = useCurrentHandovers();
  const queue = useWorkQueue();
  const [open, setOpen] = useState<string | null>(null);
  if (state.status !== 'authenticated') return null;
  if (handovers.isPending || queue.isPending) return <SkeletonList rows={4} />;
  if (handovers.isError || queue.isError) {
    return (
      <Banner tone="warning" action={<Button kind="secondary" onClick={() => { void handovers.refetch(); void queue.refetch(); }}>Thử lại</Button>}>
        Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.
      </Banner>
    );
  }

  const me = state.user.id;
  // Ca trước đã gửi và người gửi không phải mình: cần tiếp nhận (không tự tiếp nhận ca mình gửi).
  const toAccept = handovers.data.find((h) => h.status === 'SUBMITTED' && h.submittedBy !== me);
  const mine = handovers.data.find((h) => h.submittedBy === me);
  const q = queue.data;

  const items: OpenItem[] = [
    ...q.returns.map((o) => {
      const status = statusPresentation('RentalOrder', o.status);
      return orderItem(o, { tone: status.tone as 'active', label: status.label }, 'Nhận lại xe khi khách trả');
    }),
    ...q.overdue.map((o) => orderItem(o, { tone: 'attention', label: 'Quá hạn' }, 'Liên hệ khách và nhận lại xe')),
    ...q.readinessChecks.map((v): OpenItem => ({
      key: v.vehicleId, title: vehicleText(v), summary: 'Cần kiểm tra sẵn sàng', to: `/xe/${v.vehicleId}/san-sang`,
      badge: { tone: 'waiting', label: 'Vệ sinh, kiểm tra sẵn sàng' }, details: [['Xe', vehicleText(v)], ['Việc tiếp theo', 'Kiểm tra sẵn sàng']],
    })),
    ...q.incidentsToVerify.map((i): OpenItem => ({
      key: i.incidentId, title: `Sự cố ${i.incidentId}`, summary: 'Cần xác minh', to: `/su-co/${i.incidentId}`, badge: { tone: 'neutral', label: 'Mới lập' },
      details: [
        ...(i.description ? [['Vấn đề', i.description] as [string, string]] : []),
        ...(i.vehiclePlate ? [['Xe', vehicleText(i)] as [string, string]] : []),
        ...(i.customerName ? [['Khách', i.customerName] as [string, string]] : []),
        ...(i.createdAt ? [['Lập lúc', formatDateTime(i.createdAt)] as [string, string]] : []),
        ...(i.reportedByName ? [['Người lập', i.reportedByName] as [string, string]] : []),
        ['Hạn xác minh', i.verifyDeadlineAt ? formatDateTime(i.verifyDeadlineAt) : 'Chưa có'],
        ['Việc tiếp theo', 'Xác minh sự cố'],
      ],
    })),
    ...q.maintenanceOrders.map((m): OpenItem => ({
      key: m.maintenanceOrderId, title: `Lệnh ${m.maintenanceOrderId}`, summary: vehicleText(m), to: `/bao-duong/${m.maintenanceOrderId}`,
      badge: { tone: m.status === 'OPEN' ? 'neutral' : 'active', label: m.status === 'OPEN' ? 'Mới lập' : 'Đang sửa nội bộ' },
      details: [
        ...(m.reason ? [['Lý do', m.reason] as [string, string]] : []),
        ['Xe', vehicleText(m)],
        ...(m.createdAt ? [['Lập lúc', formatDateTime(m.createdAt)] as [string, string]] : []),
        ...(m.createdByName ? [['Người lập', m.createdByName] as [string, string]] : []),
        ['Phân công', m.assignedToMe ? 'Giao cho bạn' : 'Chưa phân công'],
        ['Việc tiếp theo', m.status === 'OPEN' ? 'Bắt đầu hoặc gửi garage' : 'Ghi kết quả và đóng lệnh'],
      ],
    })),
  ];

  return (
    <div className="stack">
      {toAccept ? (
        <Banner tone="waiting" action={<Link to={`/ca/tiep-nhan/${toAccept.id}`} className="btn btn--primary btn--md">Tiếp nhận ca</Link>}>
          Ca trước đã bàn giao{toAccept.deadlineAt ? `, cần tiếp nhận trước ${formatDateTime(toAccept.deadlineAt)}` : ''}.
        </Banner>
      ) : null}
      {mine?.status === 'SUBMITTED' ? <Banner tone="info">Bạn đã gửi bàn giao ca {mine.id}, chờ ca sau tiếp nhận.</Banner> : null}

      <section className="card stack" aria-label="Ca hiện tại">
        <h2 className="text-h2" style={{ margin: 0 }}>Đang mở trong ca</h2>
        {items.length === 0 ? (
          <EmptyState title="Chưa có mục nào" body="Đơn đang thuê, xe đang kiểm tra, sự cố và lệnh bảo dưỡng đang mở sẽ hiện ở đây." />
        ) : (
          <ul className="work-list">
            {items.map((it) => {
              const expanded = open === it.key;
              return (
                <li key={it.key} className="expandable">
                  <button type="button" className="expandable__head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : it.key)}>
                    <span>
                      <span className="text-title">{it.title}</span>
                      <span className="text-small text-muted work-row__line">{it.summary}</span>
                    </span>
                    <span className="row">
                      <StatusBadge tone={it.badge.tone} label={it.badge.label} />
                      {expanded ? <ChevronUp size={20} aria-hidden="true" /> : <ChevronDown size={20} aria-hidden="true" />}
                    </span>
                  </button>
                  {expanded ? (
                    <div className="expandable__body stack" style={{ gap: 'var(--space-2)' }}>
                      <dl className="kv">
                        {it.details.map(([label, value]) => <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}
                      </dl>
                      <div className="row">
                        <Link to={it.to} className="btn btn--secondary btn--md">Mở chi tiết</Link>
                        <Button kind="ghost" onClick={() => setOpen(null)}>Thu gọn</Button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Link to="/ca/ban-giao" className="btn btn--primary btn--lg">Bàn giao ca</Link>
      </div>
    </div>
  );
}
