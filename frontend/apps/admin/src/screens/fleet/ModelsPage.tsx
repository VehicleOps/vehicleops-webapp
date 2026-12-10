import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { VEHICLE_TYPE_OPTIONS, formatMoney, fuelLabel, transmissionLabel, vehicleTypeLabel } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, DataTable, Drawer, EmptyState, Select, SkeletonList, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import type { ListResponse, VehicleModelFull } from '../../types';

/** QT-20 Mẫu xe: bảng, ngăn kéo tạo (c) và sửa (b). Giá và cọc đổi ở Bảng giá (QT-21). */
export function ModelsPage() {
  const [editing, setEditing] = useState<VehicleModelFull | 'new' | null>(null);
  const query = useQuery({
    queryKey: ['vehicle-models', 'admin'],
    queryFn: async () => (await internalApi.get<ListResponse<VehicleModelFull>>('/vehicle-models')).data.items,
  });
  const rows = query.data ?? [];
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'flex-end' }}><Button onClick={() => setEditing('new')}>Tạo mẫu xe</Button></div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={4} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có mẫu xe" body="Tạo mẫu xe để khách có thể đặt." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Mẫu xe" rows={rows} rowKey={(m) => m.id} onRowClick={(m) => setEditing(m)}
          columns={[
            { key: 'name', header: 'Mẫu xe', render: (m) => m.name },
            { key: 'type', header: 'Loại', render: (m) => vehicleTypeLabel(m.type) },
            { key: 'seats', header: 'Số chỗ', render: (m) => m.seats },
            { key: 'fuel', header: 'Nhiên liệu', render: (m) => fuelLabel(m.fuel) },
            { key: 'gear', header: 'Hộp số', render: (m) => transmissionLabel(m.transmission) },
            { key: 'rate', header: 'Giá một ngày', render: (m) => formatMoney(m.dailyRate) },
            { key: 'deposit', header: 'Mức cọc', render: (m) => formatMoney(m.depositAmount) },
          ]}
          actions={(m) => <Button kind="secondary" onClick={() => setEditing(m)}>Sửa</Button>} />
      ) : null}
      {editing ? <ModelDrawer model={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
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
