import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { maintenanceDate, maintenanceErrors } from '../maintenanceSchedule';
import { formatDateTime, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, Checkbox, ConfirmDialog, DataTable, Drawer, EmptyState, Select, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import { BRANCH_PARAM } from '../../lib';
import { useSearchParams } from 'react-router';
import type { AssignableUser, ListResponse, MaintenanceOrder, Vehicle } from '../../types';

const STATUSES = ['OPEN', 'IN_PROGRESS', 'AT_GARAGE', 'COMPLETED', 'CANCELLED'];
const ACTIVE = ['OPEN', 'IN_PROGRESS'];

function useAssignees(branchId: string | undefined) {
  return useQuery({
    queryKey: ['assignable-users', 'NVVH', branchId],
    enabled: Boolean(branchId),
    queryFn: async () => (await internalApi.get<{ items: AssignableUser[] }>('/assignable-users', { query: { role: 'NVVH', branchId: branchId! } })).data.items,
  });
}

/** QT-09 Lệnh bảo dưỡng: bảng, lập lệnh định kỳ (ngăn kéo c), phân công, hủy (hộp thoại b). */
export function MaintenancePage() {
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const branchId = params.get(BRANCH_PARAM) ?? '';
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [assigning, setAssigning] = useState<MaintenanceOrder | null>(null);
  const [cancelling, setCancelling] = useState<MaintenanceOrder | null>(null);
  const query = useQuery({
    queryKey: ['maintenance-orders', 'list', status, branchId, page],
    queryFn: async () => (await internalApi.get<ListResponse<MaintenanceOrder>>('/maintenance-orders', { query: { page, pageSize: 20, ...(status && { status }), ...(branchId && { branchId }) } })).data,
    placeholderData: (prev) => prev,
  });
  const vehicles = useQuery({
    queryKey: ['vehicles', 'all'],
    queryFn: async () => (await internalApi.get<ListResponse<Vehicle>>('/vehicles', { query: { pageSize: 100 } })).data.items,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? 0;
  const vehicleOf = (id: string) => vehicles.data?.find((v) => v.id === id);
  const done = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['maintenance-orders'] }), queryClient.invalidateQueries({ queryKey: ['vehicles'] }), queryClient.invalidateQueries({ queryKey: ['inbox'] })]);

  return (
    <div className="stack">
      <div className="row row--between">
        <div className="filter-bar">
          <Select label="Trạng thái" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Tất cả</option>
            {STATUSES.map((s) => <option key={s} value={s}>{statusPresentation('MaintenanceOrder', s).label}</option>)}
          </Select>
        </div>
        <Button onClick={() => setCreating(true)}>Lập lệnh định kỳ</Button>
      </div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={5} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có lệnh bảo dưỡng" body="Lập lệnh định kỳ hoặc chờ lệnh từ kiểm tra sẵn sàng." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Lệnh bảo dưỡng" rows={rows} rowKey={(m) => m.id}
          columns={[
            { key: 'id', header: 'Mã lệnh', render: (m) => m.id },
            { key: 'v', header: 'Xe', render: (m) => { const v = vehicleOf(m.vehicleId); return v ? `${v.plate} · ${v.modelName}` : m.vehicleId; } },
            { key: 'reason', header: 'Lý do', render: (m) => m.reason },
            { key: 'who', header: 'Người được giao', render: (m) => (m.assigneeId ? 'Đã phân công' : <span className="text-muted">Chưa phân công</span>) },
            { key: 'status', header: 'Trạng thái', render: (m) => <StatusBadge {...statusPresentation('MaintenanceOrder', m.status)} /> },
            { key: 'date', header: 'Ngày', render: (m) => (m.scheduledStartAt ? `Dự kiến ${formatDateTime(m.scheduledStartAt).slice(6)}` : formatDateTime(m.createdAt)) },
          ]}
          actions={(m) => ACTIVE.includes(m.status) ? (
            <>
              <Button kind="secondary" onClick={() => setAssigning(m)}>Phân công</Button>
              <Button kind="secondary" onClick={() => setCancelling(m)}>Hủy lệnh</Button>
            </>
          ) : null} />
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} lệnh</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
      {creating ? <CreateDrawer branchId={branchId} onClose={() => setCreating(false)} onDone={done} /> : null}
      {assigning ? <AssignDrawer order={assigning} branchId={assigning.branchId} onClose={() => setAssigning(null)} onDone={done} /> : null}
      {cancelling ? <CancelDialog order={cancelling} onClose={() => setCancelling(null)} onDone={done} /> : null}
    </div>
  );
}

function CreateDrawer({ branchId, onClose, onDone }: { branchId: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [vehicleId, setVehicleId] = useState('');
  const [reason, setReason] = useState('');
  const [scheduledStartAt, setScheduledStartAt] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const available = useQuery({
    queryKey: ['vehicles', 'available', branchId],
    queryFn: async () => (await internalApi.get<ListResponse<Vehicle>>('/vehicles', { query: { status: 'AVAILABLE', pageSize: 100, ...(branchId && { branchId }) } })).data.items,
  });
  const vehicle = available.data?.find((v) => v.id === vehicleId);
  const assignees = useAssignees(vehicle?.branchId);
  const create = useMutation({
    mutationFn: () => internalApi.post('/maintenance-orders', { body: { vehicleId, reason: reason.trim(), ...(scheduledStartAt && { scheduledStartAt }), ...(assigneeId && { assigneeId }) } }),
    onSuccess: async () => { await onDone(); onClose(); },
  });
  const errors = maintenanceErrors(create.error);
  const dateError = errors.scheduledStartAt;
  return (
    <Drawer title="Lập lệnh bảo dưỡng định kỳ" onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!vehicleId || reason.trim().length < 3} loading={create.isPending} loadingLabel="Đang lập..." onClick={() => create.mutate()}>Lập lệnh</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={dateError || errors.vehicleId || errors.reason || errors.assigneeId ? null : create.error} />
        <Select label="Xe" required value={vehicleId} onChange={(e) => { create.reset(); setVehicleId(e.target.value); setAssigneeId(''); }} error={errors.vehicleId} hint="Chỉ hiển thị xe đang sẵn sàng.">
          <option value="">Chọn xe</option>
          {available.data?.map((v) => <option key={v.id} value={v.id}>{v.plate} · {v.modelName}</option>)}
        </Select>
        <TextArea label="Nội dung bảo dưỡng" required value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason} />
        <TextInput label="Ngày dự kiến" type="date" min={maintenanceDate(0)} max={maintenanceDate(30)} hint="Bỏ trống để bảo dưỡng ngay, hoặc chọn ngày trong 30 ngày tới." value={scheduledStartAt} error={dateError}
          onChange={(e) => { setScheduledStartAt(e.target.value); if (dateError) create.reset(); }} />
        <Select label="Người thực hiện" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} error={errors.assigneeId}>
          <option value="">Chưa phân công</option>
          {assignees.data?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.staffCode})</option>)}
        </Select>
      </div>
    </Drawer>
  );
}

function AssignDrawer({ order, branchId, onClose, onDone }: { order: MaintenanceOrder; branchId: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [assigneeId, setAssigneeId] = useState(order.assigneeId ?? '');
  const assignees = useAssignees(branchId);
  const assign = useMutation({
    mutationFn: async () => {
      const cur = await internalApi.get<MaintenanceOrder>(`/maintenance-orders/${order.id}`);
      return internalApi.post(`/maintenance-orders/${order.id}/assign`, { ...(cur.etag && { ifMatch: cur.etag }), body: { assigneeId } });
    },
    onSuccess: async () => { await onDone(); onClose(); },
  });
  const errors = fieldErrorsOf(assign.error);
  return (
    <Drawer title={`Phân công lệnh ${order.id}`} onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!assigneeId} loading={assign.isPending} loadingLabel="Đang lưu..." onClick={() => assign.mutate()}>Phân công</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={Object.keys(errors).length ? null : assign.error} onReload={() => { assign.reset(); onClose(); }} />
        <Select label="Người thực hiện" required value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} error={errors.assigneeId ? 'Người này không thuộc chi nhánh của xe.' : undefined}>
          <option value="">Chọn nhân viên</option>
          {assignees.data?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.staffCode})</option>)}
        </Select>
        <Banner tone="info">Người được giao nhận thông báo và thấy lệnh ở mục Việc hôm nay.</Banner>
      </div>
    </Drawer>
  );
}

function CancelDialog({ order, onClose, onDone }: { order: MaintenanceOrder; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [reason, setReason] = useState('');
  const [retire, setRetire] = useState(false);
  const cancel = useMutation({
    mutationFn: async () => {
      const cur = await internalApi.get<MaintenanceOrder>(`/maintenance-orders/${order.id}`);
      return internalApi.post(`/maintenance-orders/${order.id}/cancel`, { ...(cur.etag && { ifMatch: cur.etag }), body: { reason: reason.trim(), retire } });
    },
    onSuccess: async () => { await onDone(); onClose(); },
  });
  return (
    <ConfirmDialog title="Hủy lệnh bảo dưỡng?" confirmLabel="Hủy lệnh" kind="danger" pending={cancel.isPending} disabled={reason.trim().length < 3}
      onConfirm={() => cancel.mutate()} onCancel={onClose}>
      <div className="stack">
        <span>Lệnh {order.id} sẽ bị hủy. Nếu lập nhầm, xe quay lại kiểm tra sẵn sàng.</span>
        <TextArea label="Lý do hủy" required value={reason} onChange={(e) => setReason(e.target.value)} />
        <Checkbox label="Thanh lý xe (không sửa nữa, không đảo ngược)" checked={retire} onChange={(e) => setRetire(e.target.checked)} />
        <ErrorBanner error={cancel.error} />
      </div>
    </ConfirmDialog>
  );
}
