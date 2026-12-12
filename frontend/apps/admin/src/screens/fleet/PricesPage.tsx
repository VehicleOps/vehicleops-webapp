import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatMoney } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, DataTable, Drawer, EmptyState, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import type { ListResponse, PriceList, VehicleModelFull } from '../../types';

const today = () => new Date().toISOString().slice(0, 10);

/** QT-21 Bảng giá, mức cọc: bảng hiện hành (a), đặt giá mới (b), lịch sử giá (c). Đơn đã tạo giữ giá cũ. */
export function PricesPage() {
  const [drawer, setDrawer] = useState<'new' | 'history' | null>(null);
  const lists = useQuery({
    queryKey: ['price-lists'],
    queryFn: async () => (await internalApi.get<ListResponse<PriceList>>('/price-lists', { anonymous: true })).data.items,
  });
  const models = useQuery({
    queryKey: ['vehicle-models', 'admin'],
    queryFn: async () => (await internalApi.get<ListResponse<VehicleModelFull>>('/vehicle-models')).data.items,
  });
  const current = lists.data?.[0];
  const nameOf = (id: string) => models.data?.find((m) => m.id === id)?.name ?? id;
  return (
    <div className="stack">
      <div className="row row--between">
        <p className="text-muted" style={{ margin: 0 }}>{current ? <>Bảng giá hiện hành, hiệu lực từ {formatDate(current.effectiveFrom)}. <StatusBadge tone="good" label="Hiện hành" /></> : null}</p>
        <span className="row">
          <Button kind="secondary" onClick={() => setDrawer('history')}>Lịch sử giá</Button>
          <Button onClick={() => setDrawer('new')} disabled={!models.data}>Đặt giá mới</Button>
        </span>
      </div>
      <ErrorBanner error={lists.error ?? models.error} onRetry={() => { void lists.refetch(); void models.refetch(); }} />
      {lists.isPending ? <SkeletonList rows={4} /> : null}
      {lists.isSuccess && !current ? <EmptyState title="Chưa có bảng giá" body="Đặt giá đầu tiên cho các mẫu xe." /> : null}
      {current ? (
        <DataTable caption="Bảng giá hiện hành" rows={current.items} rowKey={(i) => i.vehicleModelId}
          columns={[
            { key: 'm', header: 'Mẫu xe', render: (i) => nameOf(i.vehicleModelId) },
            { key: 'r', header: 'Giá một ngày', render: (i) => formatMoney(i.dailyRate) },
            { key: 'h', header: 'Giá một giờ', render: (i) => (i.hourlyRate ? formatMoney(i.hourlyRate) : '') },
            { key: 'd', header: 'Mức cọc', render: (i) => formatMoney(i.depositAmount) },
          ]} />
      ) : null}
      {drawer === 'new' && current ? <NewPriceDrawer current={current} nameOf={nameOf} onClose={() => setDrawer(null)} /> : null}
      {drawer === 'history' ? (
        <Drawer title="Lịch sử giá" onClose={() => setDrawer(null)} footer={<Button kind="secondary" onClick={() => setDrawer(null)}>Đóng</Button>}>
          <div className="stack">
            {(lists.data ?? []).map((l) => (
              <section key={l.id} className="card stack" aria-label={`Bảng giá ${l.id}`}>
                <div className="row row--between"><span className="text-body-strong">Hiệu lực từ {formatDate(l.effectiveFrom)}</span>{l === current ? <StatusBadge tone="good" label="Hiện hành" /> : <StatusBadge tone="neutral" label="Đã thay" />}</div>
                <ul className="plain-list">{l.items.map((i) => <li key={i.vehicleModelId}>{nameOf(i.vehicleModelId)}: {formatMoney(i.dailyRate)} một ngày{i.hourlyRate ? `, ${formatMoney(i.hourlyRate)} một giờ` : ''}, cọc {formatMoney(i.depositAmount)}</li>)}</ul>
              </section>
            ))}
          </div>
        </Drawer>
      ) : null}
    </div>
  );
}

function NewPriceDrawer({ current, nameOf, onClose }: { current: PriceList; nameOf: (id: string) => string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [effectiveFrom, setEffectiveFrom] = useState(today());
  const [rows, setRows] = useState(() => current.items.map((i) => ({ id: i.vehicleModelId, rate: String(i.dailyRate), hourly: String(i.hourlyRate ?? ''), deposit: String(i.depositAmount) })));
  const past = effectiveFrom !== '' && effectiveFrom < today();
  const save = useMutation({
    mutationFn: () => internalApi.post('/price-lists', { body: { effectiveFrom, items: rows.map((r) => ({ vehicleModelId: r.id, dailyRate: Number(r.rate), ...(r.hourly !== '' ? { hourlyRate: Number(r.hourly) } : {}), depositAmount: Number(r.deposit) })) } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['price-lists'] }); await queryClient.invalidateQueries({ queryKey: ['vehicle-models'] }); onClose(); },
  });
  const errors = fieldErrorsOf(save.error);
  const set = (id: string, k: 'rate' | 'hourly' | 'deposit', v: string) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  const valid = effectiveFrom !== '' && !past && rows.every((r) => Number(r.rate) > 0 && Number(r.deposit) > 0 && (r.hourly === '' || Number(r.hourly) > 0));
  return (
    <Drawer title="Đặt giá mới" onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!valid} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Đặt giá mới</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={Object.keys(errors).length ? null : save.error} />
        <TextInput label="Hiệu lực từ" required type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} error={past ? 'Ngày hiệu lực không được ở quá khứ.' : errors.effectiveFrom} />
        {rows.map((r) => (
          <fieldset key={r.id} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="text-body-strong">{nameOf(r.id)}</legend>
            <TextInput label={`Giá một ngày, ${nameOf(r.id)} (đ)`} type="number" min={1} value={r.rate} onChange={(e) => set(r.id, 'rate', e.target.value)} />
            <TextInput label={`Giá một giờ, ${nameOf(r.id)} (đ)`} type="number" min={1} value={r.hourly} onChange={(e) => set(r.id, 'hourly', e.target.value)} hint="Áp dụng cho phần lẻ không quá ngưỡng tính thêm một ngày" />
            <TextInput label={`Mức cọc, ${nameOf(r.id)} (đ)`} type="number" min={1} value={r.deposit} onChange={(e) => set(r.id, 'deposit', e.target.value)} />
          </fieldset>
        ))}
        <Banner tone="info">Đơn đã tạo giữ giá cũ; giá mới áp dụng cho đơn tạo từ ngày hiệu lực.</Banner>
      </div>
    </Drawer>
  );
}
