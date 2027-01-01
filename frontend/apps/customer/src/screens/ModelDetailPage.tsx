import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { hasRentalPrice, rentalModel, type RentalModelResponse, formatMoney, fuelLabel, transmissionLabel, vehicleTypeLabel } from '@vehicleops/domain';
import { Banner, Button, NotFoundPage, Select, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { api } from '../api/client';
import type { VehicleModel } from '../api/types';
import { readBooking, toApiIso, validateTimes, whenHint, writeBooking } from '../booking';
import { PolicyTerms } from '../PolicyTerms';
import { useBranches } from '../queries';
import { VehiclePhoto, VehiclePhotoCredit } from '../VehiclePhoto';

interface AvailabilityResponse {
  items: VehicleModel[];
}

/** KH-05 Chi tiết mẫu xe. Chính sách hủy và trả trễ đọc từ tham số, không viết cứng. */
export function ModelDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const booking = readBooking(params);
  const branches = useBranches();
  const branchId = booking.branch || branches.data?.[0]?.id || '';
  const times = validateTimes(booking.from, booking.to);
  const timesValid = !times.from && !times.to;

  const model = useQuery({
    queryKey: ['vehicle-models', id],
    queryFn: async () => (await api.get<RentalModelResponse>(`/vehicle-models/${id}`, { anonymous: true })).data,
    select: rentalModel,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  const availability = useQuery({
    queryKey: ['availability', 'model', id, branchId, booking.from, booking.to],
    enabled: Boolean(branchId) && timesValid,
    queryFn: async () =>
      (
        await api.get<AvailabilityResponse>('/availability', {
          anonymous: true,
          query: { branchId, vehicleModelId: id, from: toApiIso(booking.from), to: toApiIso(booking.to) },
        })
      ).data,
  });

  if (model.isPending) return <SkeletonList rows={4} />;
  if (model.isError) {
    if (model.error instanceof ApiError && model.error.status === 404) {
      return <NotFoundPage action={<Link to="/tim-xe" className="btn btn--primary btn--md">Về danh sách xe</Link>} />;
    }
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void model.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }

  const m = model.data;
  if (!hasRentalPrice(m)) {
    return <Banner tone="attention">Mẫu xe này chưa có giá thuê và tiền cọc hiện hành. Vui lòng chọn mẫu khác.</Banner>;
  }
  const soldOut = availability.isSuccess && !availability.data.items.some((x) => x.id === m.id);
  const update = (patch: Partial<typeof booking>) => setParams(writeBooking({ ...booking, branch: branchId, ...patch }), { replace: true });
  const canBook = timesValid && Boolean(branchId) && availability.isSuccess && !soldOut && !availability.isFetching;
  // Ước tính trước khi gửi (Mục 14.5); số chính thức là báo giá của máy chủ ở bước xác nhận.
  const days = timesValid ? Math.max(1, Math.ceil((new Date(toApiIso(booking.to)).getTime() - new Date(toApiIso(booking.from)).getTime()) / 86_400_000)) : 0;

  function book() {
    navigate(`/dat-xe?${writeBooking({ model: m.id, branch: branchId, from: booking.from, to: booking.to })}`);
  }

  return (
    <div className="stack">
      <Link to={`/tim-xe?${writeBooking({ branch: branchId, from: booking.from, to: booking.to })}`} className="link">← Kết quả tìm xe</Link>
      <div className="model-detail">
        <div className="model-detail__photo">
          <VehiclePhoto name={m.name} type={m.type} large />
          <VehiclePhotoCredit name={m.name} type={m.type} />
        </div>

        <div className="model-detail__book stack">
          <div className="row row--between">
            <h1 className="text-h1" style={{ margin: 0 }}>{m.name}</h1>
            <StatusBadge tone="neutral" label={vehicleTypeLabel(m.type)} />
          </div>
          <section className="card stack" aria-label="Đặt xe">
            <p className="price" style={{ margin: 0 }}>{formatMoney(m.dailyRate)} <span className="text-muted">/ ngày</span></p>
            <h2 className="text-title" style={{ margin: 0 }}>Thời gian thuê</h2>
            <Select label="Chi nhánh" value={branchId} onChange={(e) => update({ branch: e.target.value })}>
              {(branches.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </Select>
            <div className="field-pair">
              <TextInput label="Nhận xe" type="datetime-local" value={booking.from} hint={whenHint(booking.from)} onChange={(e) => update({ from: e.target.value })} error={booking.from || booking.to ? times.from : undefined} />
              <TextInput label="Trả xe" type="datetime-local" value={booking.to} hint={whenHint(booking.to)} onChange={(e) => update({ to: e.target.value })} error={booking.from || booking.to ? times.to : undefined} />
            </div>
            {availability.isError && <Banner tone="warning" action={<Button kind="secondary" onClick={() => void availability.refetch()}>Thử lại</Button>}>Chưa kiểm tra được xe trống.</Banner>}
            {soldOut ? <Banner tone="warning">Mẫu xe này đã hết xe trong khung thời gian đã chọn. Hãy chọn thời gian khác.</Banner> : null}
            {!timesValid && !booking.from && !booking.to ? <p className="text-small text-muted" style={{ margin: 0 }}>Chọn thời gian nhận và trả xe để đặt.</p> : null}
            {days > 0 ? (
              <dl className="kv">
                <dt>Ước tính tiền thuê ({days} ngày)</dt><dd className="text-body-strong">{formatMoney(m.dailyRate * days)}</dd>
              </dl>
            ) : null}
            <Button size="lg" onClick={book} disabled={!canBook}>Đặt xe</Button>
          </section>
        </div>

        <div className="model-detail__info stack">
          <section className="card stack" aria-label="Thông số">
            <dl className="kv">
              <dt>Số chỗ</dt><dd>{m.seats} chỗ</dd>
              <dt>Nhiên liệu</dt><dd>{fuelLabel(m.fuel)}</dd>
              {m.transmission ? <><dt>Hộp số</dt><dd>{transmissionLabel(m.transmission)}</dd></> : null}
              <dt>Tiền cọc (hoàn lại)</dt><dd>{formatMoney(m.depositAmount)}</dd>
            </dl>
          </section>
          <section className="card stack" aria-label="Chính sách">
            <h2 className="text-title" style={{ margin: 0 }}>Chính sách hủy và trả xe</h2>
            <PolicyTerms />
          </section>
        </div>
      </div>
    </div>
  );
}
