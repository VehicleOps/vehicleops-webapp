import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatDate, formatDateTime, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, ConfirmDialog, Drawer, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import { useBranches } from '../../lib';
import type { Vehicle, VehicleTimelineItem } from '../../types';
import { DocsExpiry, useDocsReminderDays } from './VehiclesPage';

const DOC_LABEL = { REGISTRATION: 'Đăng kiểm', INSURANCE: 'Bảo hiểm TNDS' } as const;
const ENTITY_LABEL: Record<string, string> = { Vehicle: 'Xe', Incident: 'Sự cố', MaintenanceOrder: 'Lệnh bảo dưỡng' };

/** Mô tả một dòng thời gian của xe bằng nhãn trạng thái tiếng Việt (API trả `label: null`, Mục 19.21). */
function timelineText(i: VehicleTimelineItem): string {
  if (i.entityType === 'Vehicle' && i.to) {
    const to = statusPresentation('Vehicle', i.to).label;
    return i.from ? `Xe chuyển từ "${statusPresentation('Vehicle', i.from).label}" sang "${to}"` : `Xe ở trạng thái "${to}"`;
  }
  const to = i.to ? statusPresentation(i.entityType === 'Incident' ? 'Incident' : 'MaintenanceOrder', i.to).label : '';
  return `${ENTITY_LABEL[i.entityType] ?? 'Hồ sơ'} ${i.entityId}${to ? `: ${to}` : ''}`;
}

type Dialog = 'retire' | null;

/** QT-10b/d Chi tiết phương tiện; QT-10e sửa thông tin. Đưa vào khai thác, khôi phục, thanh lý theo trạng thái. */
export function VehicleDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const days = useDocsReminderDays();
  const branches = useBranches();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [editing, setEditing] = useState(false);
  const [addingDoc, setAddingDoc] = useState(false);
  const [reason, setReason] = useState('');
  const query = useQuery({
    queryKey: ['vehicles', id],
    queryFn: async () => { const r = await internalApi.get<Vehicle>(`/vehicles/${id}`); return { vehicle: r.data, etag: r.etag }; },
  });
  const timeline = useQuery({
    queryKey: ['vehicles', id, 'timeline'],
    queryFn: async () => (await internalApi.get<{ items: VehicleTimelineItem[] }>(`/vehicles/${id}/timeline`)).data.items,
  });
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['vehicles'] }), queryClient.invalidateQueries({ queryKey: ['inbox'] })]);
  const act = useMutation({
    mutationFn: (a: 'activate' | 'restore' | 'retire') => internalApi.post(`/vehicles/${id}/${a}`, { ...(query.data?.etag && { ifMatch: query.data.etag }), body: a === 'retire' ? { reason: reason.trim() } : {} }),
    onSuccess: async () => { setDialog(null); setReason(''); await refresh(); },
  });
  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError || !query.data) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const v = query.data.vehicle;
  const status = statusPresentation('Vehicle', v.status);
  const notActivated = v.status === 'OUT_OF_SERVICE' && v.statusReason === 'NOT_ACTIVATED';
  const outOfService = v.status === 'OUT_OF_SERVICE';
  const branch = branches.data?.find((b) => b.id === v.branchId)?.name ?? v.branchId;
  const reload = () => { act.reset(); void query.refetch(); };
  const conflict = act.error instanceof ApiError && act.error.status === 409 && act.error.code === 'SCHEDULE_CONFLICT';

  return (
    <div className="stack">
      <Link to="/doi-xe/phuong-tien" className="link">← Phương tiện</Link>
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>{v.plate} · {v.modelName}</h1>
        <StatusBadge {...status} />
      </div>
      {outOfService ? <Banner tone="attention">{notActivated ? 'Xe chưa được đưa vào khai thác.' : `Xe đang ngưng khai thác${v.statusReason ? `: ${v.statusReason}` : ''}.`}</Banner> : null}
      {conflict ? <Banner tone="attention">Xe còn đơn đã giữ chỗ nên chưa thể thanh lý.</Banner> : null}
      <ErrorBanner error={conflict ? null : act.error} onReload={reload} onRetry={() => act.reset()} />

      <section className="card stack" aria-label="Thông tin xe">
        <dl className="kv">
          <dt>Chi nhánh</dt><dd>{branch}</dd>
          <dt>ODO</dt><dd>{v.odo.toLocaleString('vi-VN')} km</dd>
          {v.energyLevel !== undefined ? <><dt>Nhiên liệu hoặc pin</dt><dd>{v.energyLevel}%</dd></> : null}
          {v.maintenanceDue ? <><dt>Bảo dưỡng</dt><dd><StatusBadge tone="warning" label="Đến hạn bảo dưỡng định kỳ" /></dd></> : null}
        </dl>
      </section>

      <section className="card stack" aria-label="Giấy tờ">
        <div className="row row--between">
          <h2 className="text-h2" style={{ margin: 0 }}>Giấy tờ</h2>
          <Button kind="secondary" onClick={() => setAddingDoc(true)}>Cập nhật giấy tờ</Button>
        </div>
        {(v.documents ?? []).length === 0 ? <p className="text-muted" style={{ margin: 0 }}>Chưa có giấy tờ nào.</p> : (
          <dl className="kv">
            {(v.documents ?? []).map((d) => <><dt key={`${d.type}-t`}>{DOC_LABEL[d.type]}</dt><dd key={`${d.type}-d`}>{d.number} · <DocsExpiry date={d.expiresAt} days={days.data ?? 30} /></dd></>)}
          </dl>
        )}
      </section>

      <section className="card stack" aria-label="Dòng thời gian">
        <h2 className="text-h2" style={{ margin: 0 }}>Dòng thời gian</h2>
        {timeline.data?.length ? (
          <ul className="timeline">{timeline.data.map((i, n) => <li key={n}><span className="text-small text-muted">{formatDateTime(i.at)}</span><br />{timelineText(i)}</li>)}</ul>
        ) : <p className="text-muted" style={{ margin: 0 }}>Chưa có sự kiện.</p>}
      </section>

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button kind="secondary" disabled={v.status === 'IN_USE' || v.status === 'RETIRED'} onClick={() => setEditing(true)}>Sửa thông tin</Button>
        {outOfService && !notActivated ? <Button kind="danger" onClick={() => setDialog('retire')}>Thanh lý</Button> : null}
        {notActivated ? <Button kind="danger" onClick={() => setDialog('retire')}>Thanh lý</Button> : null}
        {outOfService ? <Button loading={act.isPending} loadingLabel="Đang xử lý..." onClick={() => act.mutate(notActivated ? 'activate' : 'restore')}>{notActivated ? 'Đưa vào khai thác' : 'Khôi phục'}</Button> : null}
      </div>

      {dialog === 'retire' ? (
        <ConfirmDialog title="Thanh lý xe?" confirmLabel="Thanh lý" kind="danger" pending={act.isPending} disabled={reason.trim().length < 3}
          onConfirm={() => act.mutate('retire')} onCancel={() => { setDialog(null); act.reset(); }}>
          Thanh lý không thể hoàn tác. Xe sẽ không còn xuất hiện trong khai thác.
          <TextArea label="Lý do thanh lý" required value={reason} onChange={(e) => setReason(e.target.value)} />
          <ErrorBanner error={act.error} />
        </ConfirmDialog>
      ) : null}
      {editing ? <EditVehicleDrawer vehicle={v} etag={query.data.etag} onClose={() => setEditing(false)} /> : null}
      {addingDoc ? <DocumentDrawer vehicleId={id} onClose={() => setAddingDoc(false)} /> : null}
    </div>
  );
}

function EditVehicleDrawer({ vehicle, etag, onClose }: { vehicle: Vehicle; etag?: string | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const branches = useBranches();
  const [plate, setPlate] = useState(vehicle.plate);
  const [branchId, setBranchId] = useState(vehicle.branchId);
  const save = useMutation({
    mutationFn: () => internalApi.patch(`/vehicles/${vehicle.id}`, { ...(etag && { ifMatch: etag }), body: { plate: plate.trim().toUpperCase(), branchId } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['vehicles'] }); onClose(); },
  });
  const errors = fieldErrorsOf(save.error);
  const duplicate = save.error instanceof ApiError && save.error.status === 409 && save.error.code === 'PLATE_ALREADY_EXISTS';
  return (
    <Drawer title="Sửa thông tin phương tiện" onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!plate.trim()} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu</Button>
    </>}>
      <div className="stack">
        {duplicate ? <Banner tone="attention">Biển số đã có trong hồ sơ.</Banner> : <ErrorBanner error={Object.keys(errors).length ? null : save.error} onReload={() => { save.reset(); onClose(); }} />}
        <TextInput label="Biển số" required value={plate} onChange={(e) => setPlate(e.target.value)} error={errors.plate} />
        <Select label="Chi nhánh" value={branchId} onChange={(e) => setBranchId(e.target.value)} error={errors.branchId} hint="Chỉ chuyển chi nhánh khi xe sẵn sàng và không còn đơn giữ chỗ.">
          {branches.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      </div>
    </Drawer>
  );
}

function DocumentDrawer({ vehicleId, onClose }: { vehicleId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [type, setType] = useState<'REGISTRATION' | 'INSURANCE'>('REGISTRATION');
  const [number, setNumber] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const save = useMutation({
    mutationFn: () => internalApi.post(`/vehicles/${vehicleId}/documents`, { body: { type, number: number.trim(), expiresAt } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['vehicles'] }); onClose(); },
  });
  const errors = fieldErrorsOf(save.error);
  return (
    <Drawer title="Cập nhật giấy tờ" onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!number.trim() || !expiresAt} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu giấy tờ</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={Object.keys(errors).length ? null : save.error} />
        <Select label="Loại giấy tờ" value={type} onChange={(e) => setType(e.target.value as typeof type)} error={errors.type}>
          <option value="REGISTRATION">{DOC_LABEL.REGISTRATION}</option>
          <option value="INSURANCE">{DOC_LABEL.INSURANCE}</option>
        </Select>
        <TextInput label="Số giấy tờ" required value={number} onChange={(e) => setNumber(e.target.value)} error={errors.number} />
        <TextInput label="Hiệu lực đến" required type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} error={errors.expiresAt} />
        <p className="text-small text-muted" style={{ margin: 0 }}>Hạn hiện hành là {expiresAt ? formatDate(expiresAt) : 'ngày bạn chọn'}; cập nhật thay thế giấy tờ cùng loại.</p>
      </div>
    </Drawer>
  );
}
