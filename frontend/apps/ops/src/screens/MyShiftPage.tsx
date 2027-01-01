import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { newIdempotencyKey } from '@vehicleops/api-client';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import { Fragment, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatMoney, formatDateTime, incidentDescription, statusPresentation } from '@vehicleops/domain';
import { internalApi, isDemoApi, useInternalSession } from '@vehicleops/internal-auth';
import { Banner, Button, EmptyState, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { type CurrentShift, useCurrentHandovers, useCurrentShift, useWorkQueue } from '../queries';
import type { Handover, WorkOrderItem } from '../types';
import { vehicleText } from '../vehicleText';

function OpenFloat({ shiftId }: { shiftId: string }) {
  const client = useQueryClient();
  const online = useOnlineNow();
  const [amount, setAmount] = useState('');
  const key = useRef<{ value: number; id: string } | null>(null);
  const value = Number(amount.replace(/\./g, ''));
  const valid = /^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(amount) && value <= 999999999999;
  const open = useMutation({
    mutationFn: async () => {
      if (key.current?.value !== value) key.current = { value, id: newIdempotencyKey() };
      return (await internalApi.post<CurrentShift>(`/shifts/${shiftId}/open`, {
        body: { openingBalance: value }, idempotencyKey: key.current.id,
      })).data;
    },
    onSuccess: (data) => client.setQueryData(['current-shift'], data),
    onError: () => void client.invalidateQueries({ queryKey: ['current-shift'] }),
  });
  const error = fieldErrorsOf(open.error).openingBalance;
  return (
    <section className="card stack" aria-label="Mở ca">
      <TextInput label="Tiền mặt đầu ca" required inputMode="numeric" value={amount} disabled={open.isPending}
        onChange={(e) => { setAmount(e.target.value.trim()); open.reset(); }}
        error={error ?? (amount && !valid ? 'Nhập số nguyên đồng từ 0 đến 999.999.999.999.' : undefined)}
        hint={valid ? `Số đếm được là ${formatMoney(value)}. Sau khi mở ca, bạn không thể sửa số này.` : 'Nhập số tiền đếm được trong két, kể cả khi bằng 0.'} />
      {!error && <ErrorBanner error={open.error} />}
      <Button disabled={!valid || !online || open.isPending} loading={open.isPending} onClick={() => open.mutate()}>
        {online ? 'Mở ca' : 'Mở ca (cần mạng)'}
      </Button>
    </section>
  );
}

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
  const current = useCurrentShift();
  const pendingId = current.data?.pendingHandoverId;
  const listed = handovers.data?.find((h) => h.id === pendingId);
  // H02 giữ nguyên id. Theo dõi đúng biên bản kể cả khi nó nằm ngoài trang đầu.
  const pending = useQuery({
    queryKey: ['shift-handovers', 'pending', pendingId],
    enabled: Boolean(pendingId),
    refetchInterval: 15000,
    queryFn: async () => (await internalApi.get<Handover>(`/shift-handovers/${pendingId}`)).data,
  });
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
  const shift = current.data;
  const incoming = isDemoApi() ? handovers.data.find((h) => h.status === 'SUBMITTED' && h.submittedBy !== me)
    : pending.data ?? listed;
  const toAccept = incoming?.status === 'SUBMITTED' && incoming.submittedBy !== me ? incoming : null;
  const mine = handovers.data.find((h) => h.submittedBy === me && (!shift?.shiftId || !h.shift || h.shift.id === shift.shiftId));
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
        ...(i.description ? [['Vấn đề', incidentDescription(i.description)] as [string, string]] : []),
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
      {!isDemoApi() && (current.isError ? <ErrorBanner error={current.error} onRetry={() => void current.refetch()} />
        : current.isPending ? <SkeletonList rows={1} />
        : !shift?.shiftId ? <Banner tone="info">Bạn chưa có ca làm việc vào lúc này.</Banner>
        : shift.openingBalance !== null && shift.balance !== null ? (
          <section className="card" aria-label="Két tiền mặt">
            <dl className="kv">
              <dt>Tiền mặt đầu ca</dt><dd>{formatMoney(shift.openingBalance)}</dd>
              <dt>Số dư két</dt><dd className="text-num"><strong>{formatMoney(shift.balance)}</strong></dd>
            </dl>
          </section>
        ) : pendingId ? (!toAccept && <Banner tone="waiting">{incoming?.status === 'DRAFT' ? 'Ca trước đang lập bàn giao. Hãy chờ gửi để tiếp nhận.' : 'Đang chờ xử lý bàn giao ca.'}</Banner>)
        : !mine || mine.status === 'DRAFT' ? <OpenFloat key={shift.shiftId} shiftId={shift.shiftId} /> : null)}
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

      {!pendingId && !toAccept && <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Link to="/ca/ban-giao" className="btn btn--primary btn--lg">Bàn giao ca</Link>
      </div>}
    </div>
  );
}
