import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatDateTime, statusPresentation } from '@vehicleops/domain';
import { internalApi, useInternalSession } from '@vehicleops/internal-auth';
import { Banner, Button, Popover, Select, SkeletonList, TextInput } from '@vehicleops/ui';
import { DemandStrip } from '../../DemandStrip';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import { BRANCH_PARAM, useBranches } from '../../lib';
import type { AssignableUser } from '../../types';

interface Interval { from: string; to: string }
interface Booking extends Interval { orderId: string; returnAt?: string; status: string }
interface ScheduleRow { vehicle: { id: string; plate: string; modelName: string; status: string }; bookings: Booking[]; maintenance: ({ id: string; status: string } & Partial<Interval>)[] }
interface Shift { id: string; branchId: string; date: string; startTime: string; endTime: string; staffIds: string[] }

const DAYS = 7;
const iso = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400e3);
const dayLabel = (d: Date) => iso(d).slice(5).split('-').reverse().join('/');

type Pop = { kind: 'booking'; booking: Booking; plate: string } | { kind: 'staff' } | null;

/**
 * QT-11 Lịch phân bổ, bảo dưỡng: lưới xe × ngày, dải dự báo nhu cầu (nhãn AI), hàng nhân sự theo ca.
 * Bấm khối đơn mở lớp nổi (b); "Thêm người vào ca" mở lớp nổi (c). Đổi xe đi qua lệnh có tên ở QT-14.
 */
export function SchedulePage() {
  const [params, setParams] = useSearchParams();
  const { state } = useInternalSession();
  const branches = useBranches();
  const scoped = branches.data?.filter((b) => state.status === 'authenticated' && state.user.branchIds.includes(b.id)) ?? [];
  const branchId = scoped.find((b) => b.id === params.get(BRANCH_PARAM))?.id ?? scoped[0]?.id ?? '';
  const [start, setStart] = useState(() => new Date(`${iso(new Date())}T00:00:00+07:00`));
  const [pop, setPop] = useState<Pop>(null);
  const days = Array.from({ length: DAYS }, (_, i) => addDays(start, i));
  const from = iso(start);
  const to = iso(addDays(start, DAYS));
  const schedule = useQuery({
    queryKey: ['vehicles', 'schedule', branchId, from],
    enabled: Boolean(branchId),
    queryFn: async () => (await internalApi.get<{ items: ScheduleRow[] }>('/vehicles/schedule', { query: { branchId, from: `${from}T00:00:00+07:00`, to: `${to}T00:00:00+07:00` } })).data.items,
  });
  const shifts = useQuery({
    queryKey: ['shifts', branchId],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const { data } = await internalApi.get<Shift[] | { items: Shift[] }>('/shifts');
      return (Array.isArray(data) ? data : data.items).filter((s) => s.branchId === branchId);
    },
  });
  const staff = useQuery({
    queryKey: ['assignable-users', 'NVVH', branchId],
    enabled: Boolean(branchId),
    queryFn: async () => (await internalApi.get<{ items: AssignableUser[] }>('/assignable-users', { query: { role: 'NVVH', branchId } })).data.items,
  });
  const nameOf = (id: string) => staff.data?.find((s) => s.id === id)?.name ?? id;
  const isBuffer = (b: Booking, d: Date) => Boolean(b.returnAt && new Date(b.returnAt) <= d);
  const overlaps = (b: Partial<Interval>, d: Date) => b.from && b.to && new Date(b.from) < addDays(d, 1) && new Date(b.to) > d;

  return (
    <div className="stack">
      <div className="filter-bar sched-bar">
        <Select label="Chi nhánh" value={branchId} onChange={(e) => {
          const next = new URLSearchParams(params);
          next.set(BRANCH_PARAM, e.target.value);
          setParams(next);
        }}>
          {scoped.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <Button kind="secondary" onClick={() => setStart((s) => addDays(s, -DAYS))}>Tuần trước</Button>
        <Button kind="secondary" onClick={() => setStart((s) => addDays(s, DAYS))}>Tuần sau</Button>
        <Button kind="secondary" disabled={!branchId || !staff.isSuccess} onClick={() => setPop({ kind: 'staff' })}>Thêm người vào ca</Button>
      </div>
      {branchId ? <DemandStrip branchId={branchId} days={DAYS} /> : null}
      <ErrorBanner error={schedule.error} onRetry={() => void schedule.refetch()} />
      <ErrorBanner error={branches.error ?? staff.error ?? shifts.error} onRetry={() => { void branches.refetch(); if (branchId) { void staff.refetch(); void shifts.refetch(); } }} />
      {(schedule.isPending || shifts.isPending) && branchId ? <SkeletonList rows={5} /> : null}
      {schedule.data || shifts.data ? (
        <div className="schedule-wrap">
          <table className="schedule" aria-label="Lịch phân bổ xe">
            <thead><tr><th>Xe</th>{days.map((d) => <th key={d.toISOString()}>{dayLabel(d)}</th>)}</tr></thead>
            <tbody>
              {schedule.data?.map((r) => (
                <tr key={r.vehicle.id}>
                  <th scope="row"><span className="plate">{r.vehicle.plate}</span><br /><span className="text-small text-muted">{r.vehicle.modelName}</span>
                    {r.maintenance.some((m) => !m.from || !m.to) ? <><br /><span className="schedule__block schedule__block--maint">Bảo dưỡng</span></> : null}
                    {r.vehicle.status === 'OUT_OF_SERVICE' ? <><br /><span className="text-small text-attention">{statusPresentation('Vehicle', r.vehicle.status).label}</span></> : null}</th>
                  {days.map((d, n) => (
                    <td key={d.toISOString()}>
                      {r.maintenance.some((m) => overlaps(m, d)) && <span className="schedule__block schedule__block--maint">Bảo dưỡng</span>}
                      {r.bookings.filter((b) => overlaps(b, d)).map((b) => {
                        const buffer = isBuffer(b, d);
                        // Đơn nhiều ngày vẽ thành một dải liền: bo góc ở hai đầu, chữ chỉ ở ngày đầu.
                        const first = n === 0 || buffer || !overlaps(b, addDays(d, -1));
                        const last = n === days.length - 1 || buffer || !overlaps(b, addDays(d, 1)) || isBuffer(b, addDays(d, 1));
                        const tone = buffer ? 'schedule__block--buffer' : `tone-${statusPresentation('RentalOrder', b.status).tone}`;
                        return (
                          <button key={b.orderId} type="button" className={`schedule__block ${tone}${first ? ' schedule__block--start' : ''}${last ? ' schedule__block--end' : ''}`} aria-label={b.orderId} onClick={() => setPop({ kind: 'booking', booking: b, plate: r.vehicle.plate })}>
                            {!first ? '\u00a0' : buffer ? 'Khoảng đệm' : b.orderId.length > 12 ? `Đơn ${b.orderId.slice(0, 8)}…` : b.orderId}
                          </button>
                        );
                      })}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="schedule__staff-head"><th scope="row">Nhân sự theo ca</th>{days.map((d) => <td key={d.toISOString()} />)}</tr>
              <tr>
                <th scope="row" className="text-small text-muted">Ca làm việc</th>
                {days.map((d) => (
                  <td key={d.toISOString()}>
                    {(shifts.data ?? []).filter((s) => s.date === iso(d)).map((s) => (
                      <div key={s.id} className="schedule__shift"><span className="text-small">{s.startTime}–{s.endTime}</span><br />{s.staffIds.map(nameOf).join(', ')}</div>
                    ))}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}
      {schedule.data?.length === 0 ? <p className="text-muted">Chi nhánh chưa có xe.</p> : null}
      {pop?.kind === 'booking' ? <BookingPopover booking={pop.booking} plate={pop.plate} onClose={() => setPop(null)} /> : null}
      {pop?.kind === 'staff' ? <StaffPopover key={branchId} branchId={branchId} staff={staff.data ?? []} defaultDate={from} onClose={() => setPop(null)} /> : null}
    </div>
  );
}

function BookingPopover({ booking, plate, onClose }: { booking: Booking; plate: string; onClose: () => void }) {
  return (
    <Popover title={`Đơn ${booking.orderId}`} onClose={onClose} footer={booking.status === 'CONFIRMED' ? <Link to={`/don/${booking.orderId}/doi-xe`} className="btn btn--primary btn--md">Đổi xe hoặc hủy</Link> : null}>
      <dl className="kv">
        <dt>Xe</dt><dd>{plate}</dd>
        <dt>Nhận</dt><dd>{formatDateTime(booking.from)}</dd>
        <dt>Trả</dt><dd>{formatDateTime(booking.returnAt ?? booking.to)}</dd>
        {booking.returnAt && new Date(booking.returnAt) < new Date(booking.to) && <><dt>Đệm đến</dt><dd>{formatDateTime(booking.to)}</dd></>}
        <dt>Trạng thái</dt><dd>{statusPresentation('RentalOrder', booking.status).label}</dd>
      </dl>
      <Link to={`/don/${booking.orderId}`} className="link">Xem chi tiết đơn</Link>
    </Popover>
  );
}

function StaffPopover({ branchId, staff, defaultDate, onClose }: { branchId: string; staff: AssignableUser[]; defaultDate: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('15:00');
  const [staffId, setStaffId] = useState('');
  const add = useMutation({
    mutationFn: () => internalApi.post('/shifts', { body: { branchId, date, startTime, endTime, staffIds: [staffId] } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['shifts'] }); onClose(); },
  });
  const errors = fieldErrorsOf(add.error);
  const conflict = add.error instanceof ApiError && (add.error.status === 409 || add.error.fieldErrors.some((e) => e.code === 'ASSIGNEE_NOT_ELIGIBLE'));
  return (
    <Popover title="Thêm người vào ca" onClose={onClose} footer={<Button disabled={!staffId || !date || endTime <= startTime} loading={add.isPending} loadingLabel="Đang thêm..." onClick={() => add.mutate()}>Thêm</Button>}>
      {conflict ? <Banner tone="attention">Nhân viên đã có ca trùng giờ hoặc chưa đủ điều kiện làm việc tại chi nhánh.</Banner> : <ErrorBanner error={Object.keys(errors).length ? null : add.error} />}
      <Select label="Nhân viên" required value={staffId} onChange={(e) => setStaffId(e.target.value)}>
        <option value="">Chọn nhân viên</option>
        {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.staffCode})</option>)}
      </Select>
      <TextInput label="Ngày" type="date" error={errors.date} value={date} onChange={(e) => setDate(e.target.value)} />
      <TextInput label="Giờ bắt đầu" type="time" error={errors.startTime} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
      <TextInput label="Giờ kết thúc" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} error={endTime <= startTime ? 'Giờ kết thúc phải sau giờ bắt đầu.' : errors.endTime} />
    </Popover>
  );
}
