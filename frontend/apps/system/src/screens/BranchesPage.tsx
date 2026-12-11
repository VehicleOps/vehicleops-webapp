import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, DataTable, Drawer, EmptyState, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import type { Branch, ListResponse } from '../types';

/** HT-04 Chi nhánh: danh sách, thêm, sửa, ngưng hoạt động. */
export function BranchesPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Branch | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['branches', 'all'], queryFn: async () => (await internalApi.get<ListResponse<Branch>>('/branches')).data.items });
  const toggle = useMutation({
    mutationFn: async (b: Branch) => internalApi.patch(`/branches/${b.id}`, { body: { status: b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }, ifMatch: b.etag ?? `"v${b.version}"` }),
    onSuccess: async () => { setNotice('Đã cập nhật trạng thái chi nhánh.'); await queryClient.invalidateQueries({ queryKey: ['branches'] }); },
  });
  const rows = query.data ?? [];
  return (
    <div className="stack">
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Chi nhánh</h1>
        <Button onClick={() => { setNotice(null); setEditing('new'); }}>Thêm chi nhánh</Button>
      </div>
      {notice ? <Banner tone="good">{notice}</Banner> : null}
      <ErrorBanner error={query.error ?? toggle.error} onRetry={() => void query.refetch()} onReload={() => { toggle.reset(); void query.refetch(); }} />
      {query.isPending ? <SkeletonList rows={4} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có chi nhánh" body="Thêm chi nhánh đầu tiên để bắt đầu." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Danh sách chi nhánh" rows={rows} rowKey={(b) => b.id}
          columns={[
            { key: 'id', header: 'Mã', render: (b) => b.id },
            { key: 'name', header: 'Tên', render: (b) => b.name },
            { key: 'addr', header: 'Địa chỉ', render: (b) => b.address },
            { key: 'hours', header: 'Giờ mở cửa', render: (b) => b.openHours },
            { key: 'mgr', header: 'Quản lý chi nhánh', render: (b) => (b.managers?.length ? b.managers.map((m) => `${m.fullName} (${m.staffCode}${m.phone ? `, ${m.phone}` : ''})`).join('; ') : 'Chưa có') },
            { key: 'veh', header: 'Số xe', render: (b) => b.vehicleCount ?? '—' },
            { key: 'st', header: 'Trạng thái', render: (b) => (b.status === 'ACTIVE' ? <StatusBadge tone="good" label="Đang hoạt động" /> : <StatusBadge tone="neutral" label="Ngưng hoạt động" />) },
          ]}
          actions={(b) => (
            <>
              <Button kind="secondary" onClick={() => { setNotice(null); setEditing(b); }}>Sửa</Button>
              <Button kind="secondary" loading={toggle.isPending && toggle.variables?.id === b.id} onClick={() => { setNotice(null); toggle.mutate(b); }}>{b.status === 'ACTIVE' ? 'Ngưng hoạt động' : 'Mở lại'}</Button>
            </>
          )} />
      ) : null}
      {editing ? <BranchDrawer branch={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={(m) => setNotice(m)} /> : null}
    </div>
  );
}

function BranchDrawer({ branch, onClose, onDone }: { branch: Branch | null; onClose: () => void; onDone: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(branch?.name ?? '');
  const [address, setAddress] = useState(branch?.address ?? '');
  const [openHours, setOpenHours] = useState(branch?.openHours ?? '07:00-21:00');
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), address: address.trim(), openHours: openHours.trim() };
      return branch ? internalApi.patch(`/branches/${branch.id}`, { body, ifMatch: branch.etag ?? `"v${branch.version}"` }) : internalApi.post('/branches', { body });
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['branches'] }); onDone(branch ? 'Đã lưu thông tin chi nhánh.' : 'Đã thêm chi nhánh ở trạng thái ngưng hoạt động. Gán quản lý vận hành cho chi nhánh rồi mở hoạt động.'); onClose(); },
  });
  const errors = fieldErrorsOf(save.error);
  return (
    <Drawer title={branch ? 'Sửa chi nhánh' : 'Thêm chi nhánh'} onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!name.trim() || !address.trim()} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={Object.keys(errors).length ? null : save.error} onReload={() => { save.reset(); onClose(); }} />
        <TextInput label="Tên chi nhánh" required value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <TextInput label="Địa chỉ" required value={address} onChange={(e) => setAddress(e.target.value)} error={errors.address} />
        <TextInput label="Giờ mở cửa" hint="Ví dụ 07:00-21:00" value={openHours} onChange={(e) => setOpenHours(e.target.value)} error={errors.openHours} />
      </div>
    </Drawer>
  );
}
