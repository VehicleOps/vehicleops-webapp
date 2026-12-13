import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, DataTable, Drawer, EmptyState, Select, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import type { Account, Branch, ListResponse } from '../types';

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
  const [managing, setManaging] = useState<Branch | null>(null);
  const rows = query.data ?? [];
  const legacy = rows.some((b) => b.openHours != null && b.phone == null);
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
            { key: 'hours', header: legacy ? 'Giờ mở cửa' : 'Điện thoại', render: (b) => b.phone ?? b.openHours },
            { key: 'mgr', header: 'Quản lý chi nhánh', render: (b) => (b.manager ? `${b.manager.fullName} (${b.manager.staffCode})` : b.managers?.length ? b.managers.map((m) => `${m.fullName} (${m.staffCode}${m.phone ? `, ${m.phone}` : ''})`).join('; ') : 'Chưa có') },
            { key: 'veh', header: 'Số xe', render: (b) => b.vehicleCount ?? '—' },
            { key: 'st', header: 'Trạng thái', render: (b) => (b.status === 'ACTIVE' ? <StatusBadge tone="good" label="Đang hoạt động" /> : <StatusBadge tone="neutral" label="Ngưng hoạt động" />) },
          ]}
          actions={(b) => (
            <>
              <Button kind="secondary" onClick={() => { setNotice(null); setEditing(b); }}>Sửa</Button>
              {'manager' in b && <Button kind="secondary" onClick={() => { setNotice(null); setManaging(b); }}>Gán quản lý</Button>}
              <Button kind="secondary" loading={toggle.isPending && toggle.variables?.id === b.id} onClick={() => { setNotice(null); toggle.mutate(b); }}>{b.status === 'ACTIVE' ? 'Ngưng hoạt động' : 'Mở lại'}</Button>
            </>
          )} />
      ) : null}
      {managing && <ManagerDrawer branch={managing} onClose={() => setManaging(null)} onDone={() => setNotice('Đã cập nhật quản lý chi nhánh.')} />}
      {editing ? <BranchDrawer legacy={legacy} branch={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={(m) => setNotice(m)} /> : null}
    </div>
  );
}

function ManagerDrawer({ branch, onClose, onDone }: { branch: Branch; onClose: () => void; onDone: () => void }) {
  const client = useQueryClient();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [staffId, setStaffId] = useState('');
  const staff = useQuery({
    queryKey: ['accounts', 'manager', q.trim(), page],
    queryFn: async () => (await internalApi.get<ListResponse<Account>>('/accounts', { query: { page, pageSize, ...(q.trim() && { q: q.trim() }) } })).data,
  });
  const refresh = () => Promise.all(['branches', 'accounts'].map((key) => client.invalidateQueries({ queryKey: [key] })));
  const save = useMutation({
    mutationFn: () => internalApi.put(`/branches/${branch.id}/manager`, { ifMatch: branch.etag ?? `"v${branch.version}"`, body: { staffId } }),
    onSuccess: async () => { await refresh(); onDone(); onClose(); },
  });
  const choices = staff.data?.items.filter((a) => a.status === 'ACTIVE' && a.id !== branch.manager?.id && !a.roles.includes('IT_ADMIN')) ?? [];
  const hasNext = page * pageSize < (staff.data?.meta?.total ?? 0);
  const move = (next: number) => { setStaffId(''); setPage(next); save.reset(); };
  return <Drawer title={`Gán quản lý cho ${branch.name}`} onClose={onClose} footer={<Button disabled={!choices.some((a) => a.id === staffId)} loading={save.isPending} onClick={() => save.mutate()}>Xác nhận gán quản lý</Button>}>
    <div className="stack">
      <Banner tone="attention">Quản lý hiện tại {branch.manager?.fullName ?? 'chưa được gán'}. Thao tác này thay người quản lý và đăng xuất các tài khoản liên quan.</Banner>
      <TextInput label="Tìm nhân viên" maxLength={100} value={q} disabled={save.isPending} onChange={(e) => { setQ(e.target.value); move(1); }} />
      <Select label="Quản lý mới" disabled={staff.isPending || save.isPending} value={staffId} error={fieldErrorsOf(save.error).staffId} onChange={(e) => { setStaffId(e.target.value); save.reset(); }}>
        <option value="">Chọn nhân viên</option>
        {choices.map((a) => <option key={a.id} value={a.id}>{a.fullName} · {a.staffCode}</option>)}
      </Select>
      {staff.isPending ? <SkeletonList rows={2} /> : null}
      {staff.isSuccess && choices.length === 0 ? <p className="text-muted">Không có nhân viên phù hợp trên trang này.</p> : null}
      {page > 1 || hasNext ? (
        <div className="row">
          <Button kind="secondary" disabled={page === 1 || save.isPending} onClick={() => move(page - 1)}>Trang trước</Button>
          <span>Trang {page}</span>
          <Button kind="secondary" disabled={!hasNext || save.isPending} onClick={() => move(page + 1)}>Trang sau</Button>
        </div>
      ) : null}
      <ErrorBanner error={staff.error ?? save.error} onRetry={() => void staff.refetch()} onReload={() => { void refresh(); onClose(); }} />
    </div>
  </Drawer>;
}

function BranchDrawer({ legacy, branch, onClose, onDone }: { legacy: boolean; branch: Branch | null; onClose: () => void; onDone: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(branch?.name ?? '');
  const [address, setAddress] = useState(branch?.address ?? '');
  const [phone, setPhone] = useState(branch?.phone ?? '');
  const [openHours, setOpenHours] = useState(branch?.openHours ?? '07:00-21:00');
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), address: address.trim(), ...(legacy ? { openHours: openHours.trim() } : { phone: phone.trim() }) };
      return branch ? internalApi.patch(`/branches/${branch.id}`, { body, ifMatch: branch.etag ?? `"v${branch.version}"` }) : internalApi.post('/branches', { body });
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['branches'] }); onDone(branch ? 'Đã lưu thông tin chi nhánh.' : 'Đã thêm chi nhánh ở trạng thái ngưng hoạt động. Gán quản lý vận hành cho chi nhánh rồi mở hoạt động.'); onClose(); },
  });
  const errors = fieldErrorsOf(save.error);
  return (
    <Drawer title={branch ? 'Sửa chi nhánh' : 'Thêm chi nhánh'} onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={name.trim().length < 2 || address.trim().length < 2 || (!legacy && !/^[\d\s.+-]{8,20}$/.test(phone.trim()))} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={Object.keys(errors).length ? null : save.error} onReload={() => { save.reset(); void queryClient.invalidateQueries({ queryKey: ['branches'] }); onClose(); }} />
        <TextInput label="Tên chi nhánh" maxLength={150} required value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <TextInput label="Địa chỉ" maxLength={255} required value={address} onChange={(e) => setAddress(e.target.value)} error={errors.address} />
        {legacy ? <TextInput label="Giờ mở cửa" hint="Ví dụ 07:00-21:00" value={openHours} onChange={(e) => setOpenHours(e.target.value)} error={errors.openHours} /> :
          <TextInput label="Điện thoại" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} />}
      </div>
    </Drawer>
  );
}
