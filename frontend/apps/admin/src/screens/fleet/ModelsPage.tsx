import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { VEHICLE_TYPE_OPTIONS, formatMoney, fuelLabel, transmissionLabel, vehicleTypeLabel } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, DataTable, Drawer, EmptyState, Select, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import type { ListResponse, FleetModel, FleetSpecification, VehicleModelFull } from '../../types';

/** QT-20 Mẫu xe: bảng, ngăn kéo tạo (c) và sửa (b). Giá và cọc đổi ở Bảng giá (QT-21). */
export function ModelsPage() {
  const [editing, setEditing] = useState<FleetModel | 'new' | null>(null);
  const query = useQuery({
    queryKey: ['vehicle-models', 'admin'],
    queryFn: async () => (await internalApi.get<ListResponse<FleetModel>>('/vehicle-models')).data.items,
  });
  const modern = query.data != null && !query.data.some((m) => 'name' in m);
  const rows = query.data ?? [];
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'flex-end' }}><Button disabled={!query.data} onClick={() => setEditing('new')}>Tạo mẫu xe</Button></div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={4} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có mẫu xe" body="Tạo mẫu xe để khách có thể đặt." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Mẫu xe" rows={rows} rowKey={(m) => m.id} onRowClick={(m) => setEditing(m)}
          columns={[
            { key: 'name', header: 'Mẫu xe', render: (m) => 'brand' in m ? `${m.brand} ${m.modelName} · ${m.modelYear}` : m.name },
            { key: 'type', header: 'Loại', render: (m) => 'brand' in m ? TYPE_NAMES[m.vehicleType] : vehicleTypeLabel(m.type) },
            { key: 'seats', header: 'Số chỗ', render: (m) => 'brand' in m ? m.seatingCapacity : m.seats },
            { key: 'fuel', header: 'Nhiên liệu', render: (m) => 'brand' in m ? (m.energySource === 'ELECTRIC' ? 'Điện' : 'Xăng') : fuelLabel(m.fuel) },
            { key: 'gear', header: modern ? 'Giấy phép lái xe' : 'Hộp số', render: (m) => 'brand' in m ? (m.requiredLicenseClass === 'NONE' ? 'Không yêu cầu' : `Hạng ${m.requiredLicenseClass}`) : transmissionLabel(m.transmission) },
            { key: 'rate', numeric: true, header: 'Giá một ngày', render: (m) => m.dailyRate == null ? 'Chưa đặt giá' : formatMoney(m.dailyRate) },
            { key: 'deposit', numeric: true, header: 'Mức cọc', render: (m) => m.depositAmount == null ? '—' : formatMoney(m.depositAmount) },
          ]}
          actions={(m) => <Button kind="secondary" onClick={() => setEditing(m)}>Sửa</Button>} />
      ) : null}
      {editing && editing !== 'new' && 'brand' in editing ? <SpecificationDrawer model={editing} onClose={() => setEditing(null)} /> :
        editing === 'new' && modern ? <SpecificationDrawer onClose={() => setEditing(null)} /> :
        editing ? <ModelDrawer model={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

const TYPE_NAMES = { MOPED: 'Xe gắn máy', MOTORCYCLE: 'Xe mô tô', CAR: 'Ô tô' };
function SpecificationDrawer({ model, onClose }: { model?: FleetSpecification; onClose: () => void }) {
  const client = useQueryClient();
  const [brand, setBrand] = useState(model?.brand ?? '');
  const [name, setName] = useState(model?.modelName ?? '');
  const [year, setYear] = useState(String(model?.modelYear ?? ''));
  const [type, setType] = useState(model?.vehicleType ?? 'CAR');
  const [energy, setEnergy] = useState(model?.energySource ?? 'GASOLINE');
  const [seats, setSeats] = useState(String(model?.seatingCapacity ?? ''));
  const [power, setPower] = useState(String(model?.engineCc ?? model?.motorPowerKw ?? ''));
  const [daily, setDaily] = useState('');
  const [hourly, setHourly] = useState('');
  const [deposit, setDeposit] = useState('');
  const electric = energy === 'ELECTRIC';
  const priced = !!(daily || hourly || deposit);
  const refresh = () => Promise.all(['vehicle-models', 'price-lists', 'vehicles'].map((key) => client.invalidateQueries({ queryKey: [key] })));
  const save = useMutation({
    mutationFn: () => {
      const spec = { brand: brand.trim(), modelName: name.trim(), modelYear: Number(year), seatingCapacity: Number(seats),
        ...(electric ? { motorPowerKw: Number(power) } : { engineCc: Number(power) }) };
      if (model) return internalApi.patch(`/vehicle-models/${model.id}`, { ifMatch: model.etag, body: spec });
      return internalApi.post('/vehicle-models', { body: { ...spec, vehicleType: type, energySource: energy,
        ...(priced && { dailyRate: Number(daily), hourlyRate: Number(hourly), depositAmount: Number(deposit) }) } });
    },
    onSuccess: async () => { await refresh(); onClose(); },
  });
  const errors = fieldErrorsOf(save.error);
  const ready = brand.trim() && name.trim() && Number(year) >= 1990 && Number(year) <= 2100 && Number(seats) > 0 && Number(power) > 0
    && (!priced || [daily, hourly, deposit].every((p) => Number.isSafeInteger(Number(p)) && Number(p) > 0));
  return <Drawer title={model ? 'Sửa mẫu xe' : 'Tạo mẫu xe'} onClose={onClose} footer={<>
    <Button kind="secondary" onClick={onClose}>Hủy</Button>
    <Button disabled={!ready} loading={save.isPending} onClick={() => save.mutate()}>{model ? 'Lưu' : 'Tạo mẫu xe'}</Button>
  </>}>
    <div className="stack">
      <ErrorBanner error={save.error} onReload={() => { void refresh(); onClose(); }} />
      <TextInput label="Hãng xe" required maxLength={80} value={brand} onChange={(e) => setBrand(e.target.value)} error={errors.brand} />
      <TextInput label="Tên mẫu xe" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} error={errors.modelName} />
      <TextInput label="Năm sản xuất" required type="number" min={1990} max={2100} value={year} onChange={(e) => setYear(e.target.value)} error={errors.modelYear} />
      <Select label="Loại xe" disabled={!!model} value={type} onChange={(e) => setType(e.target.value as typeof type)}>
        {Object.entries(TYPE_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Select>
      <TextInput label="Số chỗ" required type="number" min={1} max={60} value={seats} onChange={(e) => setSeats(e.target.value)} error={errors.seatingCapacity} />
      <Select label="Nhiên liệu" disabled={!!model} value={energy} onChange={(e) => { setEnergy(e.target.value as typeof energy); setPower(''); }}>
        <option value="GASOLINE">Xăng</option><option value="ELECTRIC">Điện</option>
      </Select>
      <TextInput label={electric ? 'Công suất (kW)' : 'Dung tích động cơ (cm³)'} required type="number" min={electric ? 0.01 : 1} step={electric ? 0.01 : 1} value={power} onChange={(e) => setPower(e.target.value)} error={errors.engineCc ?? errors.motorPowerKw} />
      {!model && <>
        <p className="text-muted">Để đặt giá ngay, nhập đủ ba khoản sau. Bạn cũng có thể để trống cả ba và đặt sau ở Bảng giá.</p>
        <TextInput label="Giá một ngày (đ)" type="number" min={1} value={daily} onChange={(e) => setDaily(e.target.value)} error={errors.dailyRate} />
        <TextInput label="Giá một giờ (đ)" type="number" min={1} value={hourly} onChange={(e) => setHourly(e.target.value)} error={errors.hourlyRate} />
        <TextInput label="Mức cọc (đ)" type="number" min={1} value={deposit} onChange={(e) => setDeposit(e.target.value)} error={errors.depositAmount} />
      </>}
    </div>
  </Drawer>;
}

function ModelDrawer({ model, onClose }: { model: VehicleModelFull | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(model?.name ?? '');
  const [type, setType] = useState(model?.type ?? 'O_TO');
  const [seats, setSeats] = useState(String(model?.seats ?? 5));
  const [fuel, setFuel] = useState(model?.fuel ?? 'XANG');
  const [transmission, setTransmission] = useState(model?.transmission ?? 'AT');
  const [dailyRate, setDailyRate] = useState('');
  const [deposit, setDeposit] = useState('');
  const save = useMutation({
    mutationFn: async () => {
      const common = { name: name.trim(), type, seats: Number(seats), fuel, transmission };
      if (!model) return internalApi.post('/vehicle-models', { body: { ...common, dailyRate: Number(dailyRate), depositAmount: Number(deposit) } });
      const current = await internalApi.get<VehicleModelFull>(`/vehicle-models/${model.id}`);
      return internalApi.patch(`/vehicle-models/${model.id}`, { ...(current.etag && { ifMatch: current.etag }), body: common });
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['vehicle-models'] }); onClose(); },
  });
  const errors = fieldErrorsOf(save.error);
  const exists = save.error instanceof ApiError && save.error.status === 409 && save.error.code === 'MODEL_ALREADY_EXISTS';
  const ready = name.trim() && Number(seats) > 0 && (model || (Number(dailyRate) > 0 && Number(deposit) > 0));
  return (
    <Drawer title={model ? 'Sửa mẫu xe' : 'Tạo mẫu xe'} onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!ready} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>{model ? 'Lưu thay đổi' : 'Tạo mẫu xe'}</Button>
    </>}>
      <div className="stack">
        {exists ? <Banner tone="attention">Mẫu xe này đã tồn tại.</Banner> : <ErrorBanner error={Object.keys(errors).length ? null : save.error} onReload={() => { save.reset(); onClose(); }} />}
        <TextInput label="Tên mẫu xe" required value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <Select label="Loại" value={type} onChange={(e) => setType(e.target.value)} error={errors.type}>
          {VEHICLE_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
        <TextInput label="Số chỗ" type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} error={errors.seats} />
        <Select label="Nhiên liệu" value={fuel} onChange={(e) => setFuel(e.target.value)}>
          <option value="XANG">{fuelLabel('XANG')}</option><option value="DIEN">{fuelLabel('DIEN')}</option><option value="DAU">{fuelLabel('DAU')}</option>
        </Select>
        <Select label="Hộp số" value={transmission} onChange={(e) => setTransmission(e.target.value)}>
          <option value="AT">{transmissionLabel('AT')}</option><option value="MT">{transmissionLabel('MT')}</option>
        </Select>
        {model ? <p className="text-small text-muted" style={{ margin: 0 }}>Giá và mức cọc đổi ở tab Bảng giá, mức cọc.</p> : (
          <>
            <TextInput label="Giá một ngày (đ)" required type="number" min={1} value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} error={errors.dailyRate} />
            <TextInput label="Mức cọc (đ)" required type="number" min={1} value={deposit} onChange={(e) => setDeposit(e.target.value)} error={errors.depositAmount} />
          </>
        )}
      </div>
    </Drawer>
  );
}
