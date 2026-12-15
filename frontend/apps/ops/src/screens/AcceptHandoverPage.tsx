import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney, statusPresentation } from '@vehicleops/domain';
import { internalApi, isDemoApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, Checkbox, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useOnlineNow } from '../lib';
import type { ShiftHandover } from '../types';

const TYPES = [{ value: 'CASH', label: 'Tiền mặt' }, { value: 'KEYS', label: 'Chìa khóa' }, { value: 'VEHICLE', label: 'Xe' }, { value: 'OTHER', label: 'Khác' }];

/** TN-10 Tiếp nhận ca: đối chiếu từng mục rồi tiếp nhận (H03) hoặc báo chênh lệch (H04). Người gửi không tự tiếp nhận. */
export function AcceptHandoverPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const query = useQuery({
    queryKey: ['shift-handovers', id],
    queryFn: async () => {
      const res = await internalApi.get<ShiftHandover>(`/shift-handovers/${id}`);
      return { h: res.data, etag: res.etag };
    },
  });
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [reporting, setReporting] = useState(false);
  const [type, setType] = useState('CASH');
  const [counted, setCounted] = useState('');
  const needsCount = type === 'CASH' && !isDemoApi();
  const [description, setDescription] = useState('');
  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: ['shift-handovers'] });
    await queryClient.invalidateQueries({ queryKey: ['current-shift'] });
    navigate('/ca');
  };
  const etag = query.data?.etag;
  const withEtag = etag ? { ifMatch: etag } : {};
  const accept = useMutation({ mutationFn: () => internalApi.post(`/shift-handovers/${id}/acknowledge`, { ...withEtag }), onSuccess: done });
  const report = useMutation({
    mutationFn: () => internalApi.post(`/shift-handovers/${id}/discrepancies`, { ...withEtag, body: { items: [{ type, description: description.trim(), ...(needsCount && { countedValue: Number(counted) }) }] } }),
    onSuccess: done,
  });

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const { h } = query.data;
  const cashMatches = needsCount && /^\d+$/.test(counted) &&
    Number(counted) === (h.cashInDrawer ?? h.summary.cashBalance ?? h.summary.cashCollected);
  const status = statusPresentation('ShiftHandover', h.status);
  const rows = [
    { key: 'cash', label: `Tiền mặt: hệ thống ${formatMoney(h.summary.cashBalance ?? h.summary.cashCollected)}${h.cashInDrawer !== undefined ? `, ca trước đếm ${formatMoney(h.cashInDrawer)}` : ''}` },
    { key: 'orders', label: `Đơn đang mở: ${h.summary.openOrders.length}` },
    { key: 'pickups', label: `Đơn chờ giao: ${h.summary.pendingPickups.length}` },
    { key: 'vehicles', label: `Xe tại chi nhánh: ${h.summary.vehiclesAtBranch.length}` },
    { key: 'incidents', label: `Sự cố đang mở: ${h.summary.openIncidents.length}` },
  ];
  const allChecked = rows.every((r) => checked[r.key]);
  const failure = accept.error ?? report.error;
  const errors = fieldErrorsOf(report.error);
  const reload = () => { accept.reset(); report.reset(); void query.refetch(); };
  const descOk = description.trim().length >= 3;

  return (
    <div className="stack">
      <Link to="/ca" className="link">← Ca của tôi</Link>
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Tiếp nhận ca</h1>
        <StatusBadge tone={status.tone} label={status.label} />
      </div>
      {!online ? <Banner tone="warning">Cần kết nối mạng để tiếp nhận ca.</Banner> : null}
      <ErrorBanner error={failure && Object.keys(fieldErrorsOf(failure)).length === 0 ? failure : null} onReload={reload} onRetry={() => reload()} />
      {h.status !== 'SUBMITTED' ? (
        <Banner tone="info">Bàn giao này đang ở trạng thái "{status.label}", không tiếp nhận được lúc này.</Banner>
      ) : (
        <>
          {h.deadlineAt ? <Banner tone="waiting">Cần tiếp nhận trước {formatDateTime(h.deadlineAt)}.</Banner> : null}
          <section className="card stack" aria-label="Đối chiếu bàn giao">
            <h2 className="text-h2" style={{ margin: 0 }}>Đối chiếu từng mục</h2>
            {rows.map((r) => <Checkbox key={r.key} label={`Khớp · ${r.label}`} checked={Boolean(checked[r.key])} onChange={(e) => setChecked({ ...checked, [r.key]: e.target.checked })} />)}
            {h.notes ? <p style={{ margin: 0 }}><strong>Ghi chú của ca trước:</strong> {h.notes}</p> : null}
          </section>
          {reporting ? (
            <section className="card stack" aria-label="Báo chênh lệch">
              <h2 className="text-h2" style={{ margin: 0 }}>Báo chênh lệch</h2>
              <Select label="Mục chênh lệch" value={type} onChange={(e) => setType(e.target.value)}>
                {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
              {needsCount && <TextInput label="Tiền mặt đếm khi tiếp nhận (đ)" required inputMode="numeric" value={counted} onChange={(e) => setCounted(e.target.value.trim())} error={cashMatches ? 'Số tiền đã khớp. Hãy tiếp nhận ca hoặc chọn mục khác có chênh lệch.' : errors['items[0].countedValue']} />}
              <TextArea label="Mô tả" required value={description} onChange={(e) => setDescription(e.target.value)} error={errors['items[0].description'] ?? (description !== '' && !descOk ? 'Nhập ít nhất 3 ký tự.' : undefined)} />
            </section>
          ) : null}
          <BottomActionBar>
            {reporting ? (
              <>
                <Button size="lg" disabled={!descOk || !online || cashMatches || (needsCount && !/^\d+$/.test(counted))} loading={report.isPending} loadingLabel="Đang gửi..." onClick={() => report.mutate()}>Gửi báo chênh lệch</Button>
                <Button size="lg" kind="secondary" onClick={() => setReporting(false)}>Quay lại</Button>
              </>
            ) : (
              <>
                <Button size="lg" disabled={!allChecked || !online} loading={accept.isPending} loadingLabel="Đang tiếp nhận..." onClick={() => accept.mutate()}>Tiếp nhận ca</Button>
                <Button size="lg" kind="secondary" disabled={!online} onClick={() => setReporting(true)}>Báo chênh lệch</Button>
              </>
            )}
          </BottomActionBar>
        </>
      )}
    </div>
  );
}
