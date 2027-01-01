import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { formatDateTime, hasRentalPrice, rentalModel, type RentalModelResponse, availabilityFilter, VEHICLE_TYPE_OPTIONS } from '@vehicleops/domain';
import { Banner, Button, EmptyState, Select, SkeletonList, TextInput } from '@vehicleops/ui';
import { api } from '../api/client';
import type { Branch, VehicleModel } from '../api/types';
import { inPriceRange, priceRangeError, readBooking, readPriceRange, toApiIso, validateTimes, writeBooking, whenHint } from '../booking';
import type { BookingParams } from '../booking';
import { useBranches } from '../queries';
import { ModelCard } from './ModelCard';

interface AvailabilityResponse {
  items: RentalModelResponse[];
  suggestions: VehicleModel[];
  alternativeBranchIds: string[];
}

/** Trì hoãn giá trị đổi liên tục trước khi gọi lại API (KH-04 mục 6: 300 ms). */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

const DESKTOP = '(min-width: 1024px)';

/** Máy tính hiện bộ lọc thành cột; màn hẹp hơn thì gấp lại. */
function useDesktop(): boolean {
  const [desktop, setDesktop] = useState(() => window.matchMedia?.(DESKTOP).matches ?? true);
  useEffect(() => {
    const query = window.matchMedia?.(DESKTOP);
    const onChange = () => setDesktop(query?.matches ?? true);
    query?.addEventListener('change', onChange);
    return () => query?.removeEventListener('change', onChange);
  }, []);
  return desktop;
}

/** KH-04 Tìm xe; KH-04b không có kết quả. */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const booking = readBooking(params);
  const branches = useBranches();
  const branchList: Branch[] = branches.data ?? [];
  const branchId = booking.branch || branchList[0]?.id || '';
  const times = validateTimes(booking.from, booking.to);
  const price = readPriceRange(params);
  const priceError = priceRangeError(price);
  const valid = Boolean(branchId) && !times.from && !times.to;
  const desktop = useDesktop();
  // Mở sẵn khi chưa đủ thời gian; chọn xong không tự gấp lại giữa chừng.
  const [filtersOpen, setFiltersOpen] = useState(() => !valid && !(booking.from && booking.to));
  const debounced = useDebounced({ branchId, from: booking.from, to: booking.to, type: booking.type }, 300);

  const availability = useQuery({
    queryKey: ['availability', debounced],
    enabled: valid && debounced.branchId === branchId && debounced.from === booking.from && debounced.to === booking.to,
    queryFn: async () =>
      (
        await api.get<AvailabilityResponse>('/availability', {
          anonymous: true,
          query: {
            branchId: debounced.branchId,
            from: toApiIso(debounced.from),
            to: toApiIso(debounced.to),
            ...availabilityFilter(debounced.type),
          },
        })
      ).data,
    select: (data) => ({ ...data, items: data.items.map(rentalModel).filter(hasRentalPrice).filter((m) => !debounced.type || m.type === debounced.type) }),
  });

  const update = (patch: Partial<BookingParams>) =>
    setParams(writeBooking({ ...booking, branch: branchId, ...patch, giaTu: params.get('giaTu') ?? undefined, giaDen: params.get('giaDen') ?? undefined }), { replace: true });
  const setPrice = (key: 'giaTu' | 'giaDen', value: string) => {
    const next = new URLSearchParams(params);
    if (value.trim() === '') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };
  const hasPrice = price.min !== null || price.max !== null;
  const shownItems = (availability.data?.items ?? []).filter((m) => priceError || inPriceRange(m.dailyRate, price));
  const showErrors = Boolean(booking.from || booking.to);
  const carry = writeBooking({ branch: branchId, from: booking.from, to: booking.to }).toString();
  const alternatives = (availability.data?.alternativeBranchIds ?? [])
    .map((id) => branchList.find((b) => b.id === id))
    .filter((b): b is Branch => Boolean(b));

  const fields = (
    <>
      <Select label="Chi nhánh" value={branchId} onChange={(e) => update({ branch: e.target.value })}>
        {branchList.map((b) => (
          <option key={b.id} value={b.id}>{b.name}</option>
        ))}
      </Select>
      <TextInput label="Nhận xe" type="datetime-local" value={booking.from} hint={whenHint(booking.from)} onChange={(e) => update({ from: e.target.value })} error={showErrors ? times.from : undefined} />
      <TextInput label="Trả xe" type="datetime-local" value={booking.to} hint={whenHint(booking.to)} onChange={(e) => update({ to: e.target.value })} error={showErrors ? times.to : undefined} />
      <Select label="Loại xe" value={booking.type} onChange={(e) => update({ type: e.target.value })}>
        <option value="">Tất cả</option>
        {VEHICLE_TYPE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </Select>
      <TextInput label="Giá thấp nhất mỗi ngày (đ)" type="number" inputMode="numeric" min={0} step={10000} value={params.get('giaTu') ?? ''} onChange={(e) => setPrice('giaTu', e.target.value)} />
      <TextInput label="Giá cao nhất mỗi ngày (đ)" type="number" inputMode="numeric" min={0} step={10000} value={params.get('giaDen') ?? ''} onChange={(e) => setPrice('giaDen', e.target.value)} error={priceError} />
    </>
  );

  return (
    <div className="search-layout">
      <aside className="search-filters stack" aria-label="Bộ lọc">
        <h1 className="text-h2" style={{ margin: 0 }}>Tìm xe</h1>
        {desktop ? fields : (
          <details open={filtersOpen} onToggle={(e) => setFiltersOpen(e.currentTarget.open)}>
            <summary>
              {booking.from && booking.to && !times.from && !times.to
                ? `${formatDateTime(toApiIso(booking.from))} – ${formatDateTime(toApiIso(booking.to))}`
                : 'Chọn thời gian thuê'}
              <span className="link">Bộ lọc</span>
            </summary>
            <div className="stack">{fields}</div>
          </details>
        )}
      </aside>

      <section className="stack" aria-label="Kết quả">
        {!valid ? (
          <EmptyState icon={SearchX} title="Chọn thời gian nhận và trả xe" body="Nhập chi nhánh và thời gian để xem các mẫu xe còn trống." />
        ) : availability.isPending || availability.isFetching ? (
          <SkeletonList rows={3} />
        ) : availability.isError ? (
          <Banner tone="warning" action={<Button kind="secondary" onClick={() => void availability.refetch()}>Thử lại</Button>}>
            Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.
          </Banner>
        ) : availability.data.items.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Không có mẫu xe trống"
            body="Thử đổi thời gian nhận trả xe, loại xe hoặc chi nhánh khác."
            action={
              alternatives.length > 0 ? (
                <div className="row">
                  {alternatives.map((b) => (
                    <Button key={b.id} kind="secondary" onClick={() => update({ branch: b.id })}>Xem {b.name}</Button>
                  ))}
                </div>
              ) : undefined
            }
          />
        ) : shownItems.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Không có mẫu xe trong khoảng giá này"
            body="Nới khoảng giá hoặc bỏ lọc giá để xem các mẫu xe còn trống."
            action={hasPrice ? <Button kind="secondary" onClick={() => { const next = new URLSearchParams(params); next.delete('giaTu'); next.delete('giaDen'); setParams(next, { replace: true }); }}>Bỏ lọc giá</Button> : undefined}
          />
        ) : (
          <>
            <div className="row row--between">
              <h2 className="text-h1" style={{ margin: 0 }}>{shownItems.length} mẫu xe còn trống</h2>
              <span className="text-small text-muted">Giá niêm yết để tham khảo, chốt khi tạo đơn</span>
            </div>
            <div className="model-grid">
              {shownItems.map((m) => (
                <ModelCard key={m.id} model={m} to={`/mau-xe/${m.id}?${carry}`} showAvailable />
              ))}
            </div>
          </>
        )}
        <p className="text-small text-muted" style={{ margin: 0 }}>
          Chưa tìm thấy xe phù hợp? <Link to="/" className="link">Xem các loại xe</Link>
        </p>
      </section>
    </div>
  );
}
