import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { INTERNAL_ROLES, ROLE_LABEL, internalApi, type InternalRole } from '@vehicleops/internal-auth';
import { Banner, Button, Checkbox, ConfirmDialog, DataTable, Drawer, EmptyState, SkeletonList, StatusBadge, TextArea, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import type { Account, Branch, CustomerAccount, ListResponse } from '../types';

export const COMBOS: InternalRole[][] = [['NVVH', 'ROM'], ['GIAM_DOC', 'ROM']];

/** Kiểm tra tổ hợp vai trò và chi nhánh ở phía giao diện (BR-S38); máy chủ vẫn kiểm tra lại. Trả mã lỗi hoặc rỗng. */
export function roleProblems(roles: string[], branchIds: string[]): string[] {
  const set = [...new Set(roles)].sort();
  const out: string[] = [];
  if (set.length === 0) out.push('REQUIRED_ROLE');
  else if (set.length > 1) {
    if (set.includes('IT_ADMIN')) out.push('IT_ADMIN_CANNOT_COMBINE');
    else if (!COMBOS.some((c) => [...c].sort().join() === set.join())) out.push('ROLE_COMBINATION_NOT_ALLOWED');
  }
  if (set.length === 1 && set[0] === 'IT_ADMIN' && branchIds.length) out.push('NOT_ALLOWED_FOR_ROLE');
  if (set.some((r) => r !== 'IT_ADMIN') && branchIds.length === 0) out.push('BRANCH_REQUIRED');
  return out;
}
const PROBLEM_TEXT: Record<string, string> = {
  REQUIRED_ROLE: 'Chọn ít nhất một vai trò.',
  IT_ADMIN_CANNOT_COMBINE: 'Quản trị hệ thống không được kiêm vai trò nào khác.',
  ROLE_COMBINATION_NOT_ALLOWED: 'Chỉ được kiêm Quản lý vận hành với Nhân viên vận hành, hoặc Giám đốc với Quản lý vận hành.',
  NOT_ALLOWED_FOR_ROLE: 'Quản trị hệ thống không gán chi nhánh.',
  BRANCH_REQUIRED: 'Chọn ít nhất một chi nhánh.',
  CANNOT_CHANGE_SELF: 'Không thể tự bỏ vai trò quản trị của mình.',
};
export const fmtTime = (iso: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric', hour12: false }).format(new Date(iso)).replace(/^(.*), (.*)$/, '$2 $1');
const roleText = (roles: string[]) => roles.map((r) => ROLE_LABEL[r as InternalRole] ?? 'Vai trò khác').join(', ');

function useBranches() {
  return useQuery({ queryKey: ['branches', 'all'], queryFn: async () => (await internalApi.get<ListResponse<Branch>>('/branches')).data.items });
}

/** HT-01 Tài khoản: tab Nội bộ (a) và Khách hàng (b); tạo (c), gán vai trò (HT-02), khóa và hỗ trợ truy cập (HT-03). */
export function AccountsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'khach-hang' ? 'customer' : 'internal';
  const [notice, setNotice] = useState<string | null>(null);
  const setTab = (t: 'internal' | 'customer') => { setNotice(null); setParams(t === 'customer' ? { tab: 'khach-hang' } : {}); };
  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Tài khoản</h1>
      <nav className="tabs" aria-label="Loại tài khoản">
        <button type="button" className={`tab${tab === 'internal' ? ' tab--active' : ''}`} onClick={() => setTab('internal')}>Nội bộ</button>
        <button type="button" className={`tab${tab === 'customer' ? ' tab--active' : ''}`} onClick={() => setTab('customer')}>Khách hàng</button>
      </nav>
      {notice ? <Banner tone="good">{notice}</Banner> : null}
      {tab === 'internal' ? <InternalTab onNotice={setNotice} /> : <CustomerTab onNotice={setNotice} />}
    </div>
  );
}

function useAccountActions(onNotice: (s: string) => void) {
  const queryClient = useQueryClient();
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['accounts'] }), queryClient.invalidateQueries({ queryKey: ['customer-accounts'] })]);
  const lock = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => (await internalApi.post<{ sessionsRevoked?: number }>(`/accounts/${id}/lock`, { body: { reason } })).data,
    onSuccess: async (r) => { onNotice(`Đã khóa tài khoản.${r.sessionsRevoked ? ` Đã thu hồi ${r.sessionsRevoked} phiên đăng nhập.` : ''}`); await refresh(); },
  });
  const unlock = useMutation({
    mutationFn: async (id: string) => internalApi.post(`/accounts/${id}/unlock`, { body: {} }),
    onSuccess: async () => { onNotice('Đã mở khóa tài khoản.'); await refresh(); },
  });
  const support = useMutation({
        mutationFn: async (id: string) => (await internalApi.post<{ sentTo?: string }>(`/accounts/${id}/password-reset`, { body: {} })).data,
    onSuccess: (r) => onNotice(`Đã gửi liên kết đặt lại mật khẩu${r.sentTo ? ` tới ${r.sentTo}` : ''}.`),
  });
  return { lock, unlock, support };
}

interface Target { id: string; name: string; email: string | null }

function LockDialog({ target, lock, onClose }: { target: Target; lock: ReturnType<typeof useAccountActions>['lock']; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog title="Khóa tài khoản?" confirmLabel="Khóa tài khoản" kind="danger" pending={lock.isPending} disabled={reason.trim().length < 5}
      onConfirm={() => lock.mutate({ id: target.id, reason: reason.trim() }, { onSuccess: onClose })} onCancel={() => { lock.reset(); onClose(); }}>
      <div className="stack">
        <span>{target.name} sẽ không đăng nhập được và mọi phiên đang đăng nhập bị thu hồi ngay.</span>
        <TextArea label="Lý do khóa" required value={reason} onChange={(e) => setReason(e.target.value)} />
        <ErrorBanner error={lock.error} />
      </div>
    </ConfirmDialog>
  );
}

function SupportDialog({ target, support, onClose }: { target: Target; support: ReturnType<typeof useAccountActions>['support']; onClose: () => void }) {
  return (
    <ConfirmDialog title="Hỗ trợ truy cập" confirmLabel="Gửi liên kết" pending={support.isPending} onConfirm={() => support.mutate(target.id, { onSuccess: onClose })} onCancel={() => { support.reset(); onClose(); }}>
      <div className="stack">
        <span>Gửi liên kết đặt lại mật khẩu tới email của {target.name}{target.email ? ` (${target.email})` : ''}.</span>
        <ErrorBanner error={support.error} />
      </div>
    </ConfirmDialog>
  );
}

function InternalTab({ onNotice }: { onNotice: (s: string) => void }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [assigning, setAssigning] = useState<Account | null>(null);
  const [locking, setLocking] = useState<Target | null>(null);
  const [supporting, setSupporting] = useState<Target | null>(null);
  const branches = useBranches();
  const { lock, unlock, support } = useAccountActions(onNotice);
  const query = useQuery({
    queryKey: ['accounts', 'internal', q, page],
    queryFn: async () => (await internalApi.get<ListResponse<Account>>('/accounts', { query: { page, pageSize: 20, ...(q.trim() && { q: q.trim() }) } })).data,
    placeholderData: (prev) => prev,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? rows.length;
  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name.replace(/^Chi nhánh /, '') ?? id;
  return (
    <div className="stack">
      <div className="row row--between">
        <div className="filter-bar"><TextInput label="Tìm theo tên, email hoặc mã nhân viên" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        <Button onClick={() => { onNotice(''); setCreating(true); }}>Tạo tài khoản</Button>
      </div>
      <ErrorBanner error={query.error ?? unlock.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={5} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Không có tài khoản phù hợp" body="Thử đổi từ khóa tìm kiếm." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Tài khoản nội bộ" rows={rows} rowKey={(a) => a.id}
          columns={[
            { key: 'code', header: 'Mã nhân viên', render: (a) => a.staffCode },
            { key: 'name', header: 'Họ tên', render: (a) => a.fullName },
            { key: 'email', header: 'Email', render: (a) => a.email ?? '—' },
            { key: 'roles', header: 'Vai trò', render: (a) => roleText(a.roles) },
            { key: 'br', header: 'Chi nhánh', render: (a) => (a.branchIds.length ? a.branchIds.map(branchName).join(', ') : 'Toàn hệ thống') },
            { key: 'st', header: 'Trạng thái', render: (a) => (a.status === 'LOCKED' ? <StatusBadge tone="attention" label="Đã khóa" /> : <StatusBadge tone="good" label="Đang hoạt động" />) },
            { key: 'login', header: 'Đăng nhập gần nhất', render: (a) => (a.lastLoginAt ? fmtTime(a.lastLoginAt) : 'Chưa đăng nhập') },
          ]}
          actions={(a) => (
            <>
              <Button kind="secondary" onClick={() => { onNotice(''); setAssigning(a); }}>Gán vai trò</Button>
              {a.status === 'LOCKED'
                ? <Button kind="secondary" loading={unlock.isPending && unlock.variables === a.id} onClick={() => { onNotice(''); unlock.mutate(a.id); }}>Mở khóa</Button>
                : <Button kind="secondary" onClick={() => setLocking({ id: a.id, name: a.fullName, email: a.email })}>Khóa</Button>}
              <Button kind="secondary" disabled={!a.email} onClick={() => setSupporting({ id: a.id, name: a.fullName, email: a.email })}>Hỗ trợ truy cập</Button>
            </>
          )} />
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} tài khoản</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
      {creating ? <CreateDrawer branches={branches.data ?? []} onClose={() => setCreating(false)} onDone={(code) => onNotice(`Đã tạo tài khoản${code ? ` ${code}` : ''}. Nhân viên đặt mật khẩu ở lần đăng nhập đầu tiên.`)} /> : null}
      {assigning ? <RoleDrawer account={assigning} branches={branches.data ?? []} onClose={() => setAssigning(null)} onDone={(n) => onNotice(`Đã lưu phân quyền.${n ? ` Đã thu hồi ${n} phiên, nhân viên cần đăng nhập lại để nhận quyền mới.` : ''}`)} /> : null}
      {locking ? <LockDialog target={locking} lock={lock} onClose={() => setLocking(null)} /> : null}
      {supporting ? <SupportDialog target={supporting} support={support} onClose={() => setSupporting(null)} /> : null}
    </div>
  );
}

function CustomerTab({ onNotice }: { onNotice: (s: string) => void }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [locking, setLocking] = useState<Target | null>(null);
  const [supporting, setSupporting] = useState<Target | null>(null);
  const { lock, unlock, support } = useAccountActions(onNotice);
  const query = useQuery({
    queryKey: ['customer-accounts', q, page],
    queryFn: async () => (await internalApi.get<ListResponse<CustomerAccount>>('/customer-accounts', { query: { page, pageSize: 20, ...(q.trim() && { q: q.trim() }) } })).data,
    placeholderData: (prev) => prev,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? rows.length;
  return (
    <div className="stack">
      <div className="filter-bar"><TextInput label="Tìm theo tên, điện thoại hoặc email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      <ErrorBanner error={query.error ?? unlock.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={5} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Không có khách hàng phù hợp" body="Thử đổi từ khóa tìm kiếm." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Tài khoản khách hàng" rows={rows} rowKey={(c) => c.id}
          columns={[
            { key: 'name', header: 'Họ tên', render: (c) => c.fullName },
            { key: 'phone', header: 'Điện thoại', render: (c) => c.phone ?? '—' },
            { key: 'email', header: 'Email', render: (c) => c.email ?? '—' },
            { key: 'st', header: 'Trạng thái', render: (c) => (c.status === 'LOCKED' ? <StatusBadge tone="attention" label="Đã khóa" /> : <StatusBadge tone="good" label="Đang hoạt động" />) },
            { key: 'created', header: 'Ngày tạo', render: (c) => (c.createdAt ? fmtTime(c.createdAt) : '—') },
          ]}
          actions={(c) => (
            <>
              {c.status === 'LOCKED'
                ? <Button kind="secondary" loading={unlock.isPending && unlock.variables === c.id} onClick={() => { onNotice(''); unlock.mutate(c.id); }}>Mở khóa</Button>
                : <Button kind="secondary" onClick={() => setLocking({ id: c.id, name: c.fullName, email: c.email })}>Khóa</Button>}
              <Button kind="secondary" disabled={!c.email} onClick={() => setSupporting({ id: c.id, name: c.fullName, email: c.email })}>Hỗ trợ</Button>
            </>
          )} />
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} khách hàng</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
      {locking ? <LockDialog target={locking} lock={lock} onClose={() => setLocking(null)} /> : null}
      {supporting ? <SupportDialog target={supporting} support={support} onClose={() => setSupporting(null)} /> : null}
    </div>
  );
}

function BranchChecks({ branches, value, onChange, disabled }: { branches: Branch[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  return (
    <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }} disabled={disabled}>
      <legend className="text-body-strong">Chi nhánh</legend>
      {branches.map((b) => (
        <Checkbox key={b.id} label={b.name} checked={value.includes(b.id)} onChange={(e) => onChange(e.target.checked ? [...value, b.id] : value.filter((x) => x !== b.id))} />
      ))}
    </fieldset>
  );
}

function RoleChecks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="text-body-strong">Vai trò</legend>
      {INTERNAL_ROLES.map((r) => (
        <Checkbox key={r} label={ROLE_LABEL[r]} checked={value.includes(r)} onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))} />
      ))}
    </fieldset>
  );
}

function guardCodes(error: unknown): string[] {
  return error instanceof ApiError && error.status === 422 ? error.fieldErrors.map((f) => f['code']).filter((c): c is string => typeof c === 'string') : [];
}

function CreateDrawer({ branches, onClose, onDone }: { branches: Branch[]; onClose: () => void; onDone: (staffCode: string | null) => void }) {
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const problems = roles.length ? roleProblems(roles, branchIds).filter((p) => p !== 'REQUIRED_ROLE') : [];
  const create = useMutation({
    mutationFn: async () => (await internalApi.post<Account>('/accounts', { body: { fullName: fullName.trim(), email: email.trim(), ...(phone.trim() && { phone: phone.trim() }), roles, branchIds: roles.includes('IT_ADMIN') ? [] : branchIds } })).data,
    onSuccess: async (a) => { await queryClient.invalidateQueries({ queryKey: ['accounts'] }); onDone(a.staffCode ?? null); onClose(); },
  });
  const errors = fieldErrorsOf(create.error);
  const duplicate = create.error instanceof ApiError && create.error.status === 409;
  const codes = [...problems, ...guardCodes(create.error)];
  const ready = fullName.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(email) && roles.length > 0 && problems.length === 0;
  return (
    <Drawer title="Tạo tài khoản nội bộ" onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!ready} loading={create.isPending} loadingLabel="Đang tạo..." onClick={() => create.mutate()}>Tạo tài khoản</Button>
    </>}>
      <div className="stack">
        {duplicate ? <Banner tone="attention">Email hoặc mã nhân viên đã được dùng.</Banner> : <ErrorBanner error={Object.keys(errors).length || codes.length ? null : create.error} />}
        {codes.length ? <Banner tone="attention"><ul className="plain-list">{[...new Set(codes)].map((c) => <li key={c}>{PROBLEM_TEXT[c] ?? 'Tổ hợp vai trò không hợp lệ.'}</li>)}</ul></Banner> : null}
        <p className="text-small text-muted" style={{ margin: 0 }}>Mã nhân viên do hệ thống cấp sau khi tạo.</p>
        <TextInput label="Họ tên" required value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.fullName} />
        <TextInput label="Email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <TextInput label="Điện thoại" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} />
        <RoleChecks value={roles} onChange={setRoles} />
        <BranchChecks branches={branches} value={branchIds} onChange={setBranchIds} disabled={roles.length === 1 && roles[0] === 'IT_ADMIN'} />
      </div>
    </Drawer>
  );
}

/** HT-02a Gán vai trò, chi nhánh; HT-02b tổ hợp không hợp lệ bị từ chối, vai trò cũ giữ nguyên. */
function RoleDrawer({ account, branches, onClose, onDone }: { account: Account; branches: Branch[]; onClose: () => void; onDone: (sessionsRevoked: number) => void }) {
  const queryClient = useQueryClient();
  const [roles, setRoles] = useState<string[]>(account.roles);
  const [branchIds, setBranchIds] = useState<string[]>(account.branchIds);
  const problems = roleProblems(roles, branchIds);
  const save = useMutation({
    mutationFn: async () => (await internalApi.post<{ sessionsRevoked?: number }>(`/accounts/${account.id}/role-assignments`, { body: { roles, branchIds: roles.length === 1 && roles[0] === 'IT_ADMIN' ? [] : branchIds } })).data,
    onSuccess: async (r) => { await queryClient.invalidateQueries({ queryKey: ['accounts'] }); onDone(r.sessionsRevoked ?? 0); onClose(); },
  });
  const codes = [...new Set([...problems, ...guardCodes(save.error)])];
  return (
    <Drawer title={`Gán vai trò: ${account.fullName}`} onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={problems.length > 0} loading={save.isPending} loadingLabel="Đang lưu..." onClick={() => save.mutate()}>Lưu thay đổi</Button>
    </>}>
      <div className="stack">
        {codes.length ? <Banner tone="attention"><p style={{ margin: 0 }}>Thay đổi không được áp dụng, vai trò hiện tại giữ nguyên.</p><ul className="plain-list">{codes.map((c) => <li key={c}>{PROBLEM_TEXT[c] ?? 'Tổ hợp vai trò không hợp lệ.'}</li>)}</ul></Banner> : null}
        <ErrorBanner error={guardCodes(save.error).length ? null : save.error} onReload={() => { save.reset(); onClose(); }} />
        <RoleChecks value={roles} onChange={setRoles} />
        <BranchChecks branches={branches} value={branchIds} onChange={setBranchIds} disabled={roles.length === 1 && roles[0] === 'IT_ADMIN'} />
      </div>
    </Drawer>
  );
}
