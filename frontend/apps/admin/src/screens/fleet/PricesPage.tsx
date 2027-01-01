import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatMoney } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, DataTable, Drawer, EmptyState, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import type { ListResponse, PriceList, FleetModel } from '../../types';

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

/** QT-21 Bảng giá, mức cọc: bảng hiện hành (a), đặt giá mới (b), lịch sử giá (c). Đơn đã tạo giữ giá cũ. */
export function PricesPage() {
  const [drawer, setDrawer] = useState<'new' | 'history' | null>(null);
  const lists = useQuery({
    queryKey: ['price-lists'],
    queryFn: async () => (await internalApi.get<ListResponse<PriceList>>('/price-lists', { anonymous: true })).data.items,
  });
  const models = useQuery({
    queryKey: ['vehicle-models', 'admin'],
    queryFn: async () => (await internalApi.get<ListResponse<FleetModel>>('/vehicle-models')).data.items,
  });
  const active = lists.data?.filter((l) => l.status === 'CURRENT') ?? [];
  const current = active[0];
  const items = active.flatMap((l) => l.items);
  const nameOf = (id: string) => {
    const model = models.data?.find((m) => m.id === id);
    return model ? ('brand' in model ? `${model.brand} ${model.modelName} · ${model.modelYear}` : model.name) : 'Mẫu xe chưa xác định';
  };
  return (
    <div className="stack">
      <div className="row row--between">
        <p className="text-muted" style={{ margin: 0 }}>{current ? <>Bảng giá hiện hành{active.length === 1 ? `, hiệu lực từ ${formatDate(current.effectiveFrom)}` : ''}. <StatusBadge tone="good" label="Hiện hành" /></> : null}</p>
        <span className="row">
          <Button kind="secondary" onClick={() => setDrawer('history')}>Lịch sử giá</Button>
          <Button onClick={() => setDrawer('new')} disabled={!models.data?.length || !lists.isSuccess}>Đặt giá mới</Button>
        </span>
      </div>
      <ErrorBanner error={lists.error ?? models.error} onRetry={() => { void lists.refetch(); void models.refetch(); }} />
      {lists.isPending ? <SkeletonList rows={4} /> : null}
      {lists.isSuccess && !current ? <EmptyState title="Chưa có bảng giá" body="Đặt giá đầu tiên cho các mẫu xe." /> : null}
      {current ? (
        <DataTable caption="Bảng giá hiện hành" rows={items} rowKey={(i) => i.vehicleModelId}
          columns={[
            { key: 'm', header: 'Mẫu xe', render: (i) => nameOf(i.vehicleModelId) },
            { key: 'r', numeric: true, header: 'Giá một ngày', render: (i) => formatMoney(i.dailyRate) },
            { key: 'h', numeric: true, header: 'Giá một giờ', render: (i) => (i.hourlyRate ? formatMoney(i.hourlyRate) : '') },
            { key: 'd', numeric: true, header: 'Mức cọc', render: (i) => formatMoney(i.depositAmount) },
          ]} />
      ) : null}
      {drawer === 'new' && models.data ? <NewPriceDrawer models={models.data} items={items} nameOf={nameOf} onClose={() => setDrawer(null)} /> : null}
      {drawer === 'history' ? (
        <Drawer title="Lịch sử giá" onClose={() => setDrawer(null)} footer={<Button kind="secondary" onClick={() => setDrawer(null)}>Đóng</Button>}>
          <div className="stack">
            {(lists.data ?? []).map((l) => (
              <section key={l.id} className="card stack" aria-label={`Bảng giá ${l.id}`}>
                <div className="row row--between"><span className="text-body-strong">Hiệu lực từ {formatDate(l.effectiveFrom)}</span>{l.status === 'SCHEDULED' ? <StatusBadge tone="neutral" label="Sắp áp dụng" /> : l.status === 'CURRENT' ? <StatusBadge tone="good" label="Hiện hành" /> : <StatusBadge tone="neutral" label="Đã thay" />}</div>
                <ul className="plain-list">{l.items.map((i) => <li key={i.vehicleModelId}>{nameOf(i.vehicleModelId)}: {formatMoney(i.dailyRate)} một ngày{i.hourlyRate ? `, ${formatMoney(i.hourlyRate)} một giờ` : ''}, cọc {formatMoney(i.depositAmount)}</li>)}</ul>
              </section>
            ))}
          </div>
        </Drawer>
      ) : null}
    </div>
  );
}

function NewPriceDrawer({ items, models, nameOf, onClose }: { models: FleetModel[]; items: PriceList['items']; nameOf: (id: string) => string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [effectiveFrom, setEffectiveFrom] = useState(today());
  const [rows, setRows] = useState(() => models.map((m) => {
    const i = items.find((item) => item.vehicleModelId === m.id);
    return { id: m.id, requiredHourly: 'brand' in m, rate: String(i?.dailyRate ?? ''), hourly: String(i?.hourlyRate ?? ''), deposit: String(i?.depositAmount ?? '') };
  }));
  // Giữ mốc giá lúc mở ngăn kéo, chỉ ghi các mẫu người dùng đã đổi.
  const [initial] = useState(rows);
  const changed = rows.filter((r, index) => {
    const original = initial[index];
    return !r.requiredHourly || r.rate !== original?.rate || r.hourly !== original.hourly || r.deposit !== original.deposit;
  });
  const past = effectiveFrom !== '' && effectiveFrom < today();
  const save = useMutation({
    mutationFn: () => internalApi.post('/price-lists', { body: { effectiveFrom, items: changed.map((r) => ({ vehicleModelId: r.id, dailyRate: Number(r.rate), ...(r.hourly !== '' ? { hourlyRate: Number(r.hourly) } : {}), depositAmount: Number(r.deposit) })) } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['price-lists'] }); await queryClient.invalidateQueries({ queryKey: ['vehicle-models'] }); onClose(); },
  });
  const errors = fieldErrorsOf(save.error);
  const set = (id: string, k: 'rate' | 'hourly' | 'deposit', v: string) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  const positive = (s: string) => Number.isSafeInteger(Number(s)) && Number(s) > 0;
  const valid = effectiveFrom !== '' && !past && changed.length > 0 && changed.every((r) => positive(r.rate) && positive(r.deposit) && ((!r.requiredHourly && !r.hourly) || positive(r.hourly)));
  return (
    <Drawer title="Đặt giá mới" onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!valid} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Đặt giá mới</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={errors.effectiveFrom ? null : save.error} />
        <TextInput label="Hiệu lực từ" required type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} error={past ? 'Ngày hiệu lực không được ở quá khứ.' : errors.effectiveFrom} />
        {rows.some((r) => r.requiredHourly) && <p className="text-muted">Chỉ lưu những mẫu xe bạn đã sửa. Đã thay đổi {changed.length} mẫu xe.</p>}
        {rows.map((r) => (
          <fieldset key={r.id} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="text-body-strong">{nameOf(r.id)}</legend>
            <TextInput label={`Giá một ngày, ${nameOf(r.id)} (đ)`} type="number" min={1} value={r.rate} onChange={(e) => set(r.id, 'rate', e.target.value)} />
            <TextInput required={r.requiredHourly} label={`Giá một giờ, ${nameOf(r.id)} (đ)`} type="number" min={1} value={r.hourly} onChange={(e) => set(r.id, 'hourly', e.target.value)} hint="Áp dụng cho phần lẻ không quá ngưỡng tính thêm một ngày" />
            <TextInput label={`Mức cọc, ${nameOf(r.id)} (đ)`} type="number" min={1} value={r.deposit} onChange={(e) => set(r.id, 'deposit', e.target.value)} />
          </fieldset>
        ))}
        <Banner tone="info">Đơn đã tạo giữ giá cũ. Giá mới áp dụng cho đơn tạo từ ngày hiệu lực.</Banner>
      </div>
    </Drawer>
  );
}
