import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { InternalSessionProvider } from '@vehicleops/internal-auth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { roleProblems } from './screens/AccountsPage';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const ME = { id: 'NV-0003', role: 'IT_ADMIN', roles: ['IT_ADMIN'], aud: 'internal', displayName: 'Đặng Quân', email: null, branchIds: [], status: 'ACTIVE', version: 1 };
const BRANCHES = [
  { id: 'CN-Q1', name: 'Chi nhánh Quận 1', address: 'Quận 1', openHours: '07:00-21:00', status: 'ACTIVE', version: 1, etag: '"v1"', vehicleCount: 3, managers: [{ staffCode: 'NV-0001', fullName: 'Phạm Long', phone: '0900000009' }] },
  { id: 'CN-Q3', name: 'Chi nhánh Quận 3', address: 'Quận 3', openHours: '07:00-21:00', status: 'ACTIVE', version: 1 },
];
const ACCOUNTS = [
  { id: 'NV-0001', staffCode: 'NV-0001', fullName: 'Phạm Long', email: 'long@x.vn', phone: null, role: 'ROM', roles: ['ROM'], branchIds: ['CN-Q1'], status: 'ACTIVE', version: 1 },
  { id: 'NV-0004', staffCode: 'NV-0004', fullName: 'Hồ Nam', email: 'nam@x.vn', phone: null, role: 'NVVH', roles: ['NVVH'], branchIds: ['CN-Q3'], status: 'LOCKED', version: 2 },
];
type Handler = (method: string, path: string, body: unknown, headers: Headers, query: URLSearchParams) => Response | undefined;

function setup(path: string, handler: Handler = () => undefined) {
  const calls: { method: string; path: string; body: unknown; headers: Headers }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://x');
    const p = url.pathname.replace('/api/v1', '');
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const headers = new Headers(init?.headers);
    if (p === '/auth/refresh') return Response.json({ accessToken: 't' });
    if (p === '/me') return Response.json(ME);
    calls.push({ method, path: p, body, headers });
    const custom = handler(method, p, body, headers, url.searchParams);
    if (custom) return custom;
    if (p === '/branches') return Response.json({ items: BRANCHES, meta: { total: 2 } });
    if (p === '/accounts') return Response.json({ items: ACCOUNTS, meta: { total: 2 } });
    if (p === '/customer-accounts') return Response.json({ items: [{ id: 'KH-1', fullName: 'Lê Thảo', email: 'thao@x.vn', phone: '0900000001', status: 'ACTIVE' }], meta: { total: 1 } });
    return new Response('{}', { status: 404 });
  }));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queryClient}>
        <InternalSessionProvider><App /></InternalSessionProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return calls;
}

describe('quy tắc vai trò', () => {
  it('chỉ cho hai tổ hợp kiêm nhiệm', () => {
    expect(roleProblems(['ROM', 'NVVH'], ['CN-Q1'])).toEqual([]);
    expect(roleProblems(['GIAM_DOC'], [])).toEqual([]);
    expect(roleProblems(['GIAM_DOC'], ['CN-Q1'])).toContain('NOT_ALLOWED_FOR_ROLE');
    expect(roleProblems(['GIAM_DOC', 'ROM'], ['CN-Q1'])).toEqual([]);
    expect(roleProblems(['IT_ADMIN', 'ROM'], ['CN-Q1'])).toContain('IT_ADMIN_CANNOT_COMBINE');
    expect(roleProblems(['NVVH', 'GIAM_DOC'], ['CN-Q1'])).toContain('ROLE_COMBINATION_NOT_ALLOWED');
    expect(roleProblems(['NVVH'], [])).toContain('BRANCH_REQUIRED');
    expect(roleProblems(['IT_ADMIN'], ['CN-Q1'])).toContain('NOT_ALLOWED_FOR_ROLE');
  });
});

describe('Quản trị hệ thống', () => {
  it('chưa đăng nhập thì về NB-00', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (String(input).endsWith('/auth/refresh') ? new Response('{}', { status: 401 }) : new Response('{}', { status: 404 }))));
    render(<MemoryRouter initialEntries={['/tai-khoan']}><QueryClientProvider client={new QueryClient()}><InternalSessionProvider><App /></InternalSessionProvider></QueryClientProvider></MemoryRouter>);
    expect(await screen.findByText('Dành cho nhân viên vận hành, quản lý, giám đốc và quản trị hệ thống.')).toBeInTheDocument();
  });

  it('đường dẫn lạ hiện 404 trong khung phân hệ', async () => {
    setup('/khong-ton-tai');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang chính' })).toHaveAttribute('href', '/tai-khoan');
  });

  it('HT-01: liệt kê tài khoản kèm mã nhân viên, vai trò, chi nhánh, trạng thái', async () => {
    setup('/tai-khoan');
    expect(await screen.findByText('NV-0001')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Quản lý vận hành')).toBeInTheDocument();
    expect(screen.getByText('Đã khóa')).toBeInTheDocument();
    expect(screen.queryByText(/IT_ADMIN|NVVH|ROM/)).toBeNull();
  });

  it('HT-01b: tab Khách hàng', async () => {
    setup('/tai-khoan?tab=khach-hang');
    expect(await screen.findByText('Lê Thảo')).toBeInTheDocument();
  });

  it('HT-03a: khóa tài khoản cần lý do rồi gọi lock', async () => {
    const calls = setup('/tai-khoan', (m, p) => (m === 'POST' && p === '/accounts/NV-0001/lock' ? Response.json({ sessionsRevoked: 2 }) : undefined));
    const row = (await screen.findByText('Phạm Long')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Khóa' }));
    const confirm = screen.getByRole('button', { name: 'Khóa tài khoản' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Lý do khóa/), 'Nghỉ việc');
    await userEvent.click(confirm);
    await waitFor(() => expect(calls.find((c) => c.path === '/accounts/NV-0001/lock')?.body).toEqual({ reason: 'Nghỉ việc' }));
    expect(calls.find((c) => c.path.endsWith('/lock'))?.headers.get('If-Match')).toBe('"v1"');
    expect(await screen.findByText(/Đã thu hồi 2 phiên/)).toBeInTheDocument();
  });

  it('HT-03: mở khóa gọi unlock', async () => {
    const calls = setup('/tai-khoan', (m, p) => (m === 'POST' && p === '/accounts/NV-0004/unlock' ? Response.json({}) : undefined));
    const row = (await screen.findByText('Hồ Nam')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Mở khóa' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/accounts/NV-0004/unlock')).toBe(true));
  });

  it('HT-03b: hỗ trợ truy cập gửi password-reset tới email', async () => {
    const calls = setup('/tai-khoan', (m, p) => (m === 'POST' && p === '/accounts/NV-0001/password-reset' ? Response.json({ sentTo: 'l***@x.vn', expiresInMinutes: 30 }, { status: 202 }) : undefined));
    const row = (await screen.findByText('Phạm Long')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Hỗ trợ truy cập' }));
    await userEvent.click(screen.getByRole('button', { name: 'Gửi liên kết' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/accounts/NV-0001/password-reset')).toBe(true));
    expect(await screen.findByText(/Đã tiếp nhận yêu cầu gửi liên kết đặt lại mật khẩu tới l\*\*\*@x\.vn/)).toBeInTheDocument();
  });

  it('HT-02b: IT Admin kiêm vai trò khác bị chặn ngay, không gửi', async () => {
    const calls = setup('/tai-khoan');
    const row = (await screen.findByText('Phạm Long')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Gán vai trò' }));
    await userEvent.click(screen.getByLabelText('Quản trị hệ thống'));
    expect(screen.getByText('Quản trị hệ thống không được kiêm vai trò nào khác.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    expect(calls.some((c) => c.path.includes('role-assignments'))).toBe(false);
  });

  it('HT-02b: máy chủ từ chối 422 thì hiện lý do, vai trò cũ giữ nguyên', async () => {
    setup('/tai-khoan', (m, p) => (m === 'POST' && p.endsWith('/role-assignments')
      ? Response.json({ status: 422, code: 'GUARD_FAILED', errors: [{ code: 'CANNOT_CHANGE_SELF', target: 'roles' }] }, { status: 422 }) : undefined));
    const row = (await screen.findByText('Phạm Long')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Gán vai trò' }));
    await userEvent.click(screen.getByLabelText('Nhân viên vận hành'));
    await userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText(/vai trò hiện tại giữ nguyên/)).toBeInTheDocument();
  });

  it('HT-01c: dùng mã nhân viên do máy chủ cấp và chỉ gửi liên kết sau khi xác nhận', async () => {
    const calls = setup('/tai-khoan', (m, p) => {
      if (m === 'POST' && p === '/accounts') return Response.json({ id: 'A-5', staffCode: 'NV-0005', fullName: 'Quốc Bảo', email: 'bao@x.vn' }, { status: 201 });
      if (p === '/accounts/A-5/password-reset') return Response.json({ sentTo: 'b***@x.vn', expiresInMinutes: 17 }, { status: 202 });
      return undefined;
    });
    await screen.findByText('NV-0001');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    expect(screen.queryByText('NV-0005')).toBeNull();
    await userEvent.type(screen.getByLabelText(/Họ tên/), 'Quốc Bảo');
    await userEvent.type(screen.getByLabelText(/Email/), 'bao@x.vn');
    await userEvent.type(screen.getByLabelText(/Điện thoại/), '0900000123');
    await userEvent.click(screen.getByLabelText('Nhân viên vận hành'));
    await userEvent.click(screen.getByLabelText('Chi nhánh Quận 3'));
    await userEvent.click(screen.getAllByRole('button', { name: 'Tạo tài khoản' }).at(-1)!);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/accounts')?.body).not.toHaveProperty('staffCode'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/accounts')?.body).toMatchObject({ roles: ['NVVH'], branchIds: ['CN-Q3'] }));
    expect(await screen.findByText(/Đã tạo tài khoản NV-0005/)).toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith('/password-reset'))).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Gửi liên kết' }));
    expect(await screen.findByText(/Liên kết có hiệu lực trong 17 phút/)).toBeInTheDocument();
  });

  it('HT-01: lọc vai trò từ máy chủ và không cho tự khóa hoặc tự đổi vai trò', async () => {
    setup('/tai-khoan', (_, path, __, ___, query) => {
      if (path === '/accounts' && query.get('role') === 'IT_ADMIN' && query.get('page') === '1') {
        return Response.json({ items: [{ ...ME, fullName: ME.displayName, staffCode: 'NV-0003' }], meta: { total: 1 } });
      }
      return undefined;
    });
    await userEvent.selectOptions(await screen.findByLabelText('Lọc theo vai trò'), 'IT_ADMIN');
    const row = within((await screen.findByText('NV-0003')).closest('tr')!);
    expect(row.getByRole('button', { name: 'Khóa' })).toBeDisabled();
    expect(row.getByRole('button', { name: 'Gán vai trò' })).toBeDisabled();
  });

  it('HT-02: lưu phạm vi mới với phiên bản tài khoản và tải lại chi nhánh', async () => {
    const calls = setup('/tai-khoan', (m, p) => m === 'POST' && p.endsWith('/role-assignments')
      ? Response.json({ sessionsRevoked: 1 }) : undefined);
    const row = within((await screen.findByText('Phạm Long')).closest('tr')!);
    await userEvent.click(row.getByRole('button', { name: 'Gán vai trò' }));
    const save = screen.getByRole('button', { name: 'Lưu thay đổi' });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByLabelText('Chi nhánh Quận 3'));
    await userEvent.click(save);
    expect(await screen.findByText(/Đã thu hồi 1 phiên/)).toBeInTheDocument();
    const command = calls.find((c) => c.path === '/accounts/NV-0001/role-assignments');
    expect(command?.headers.get('If-Match')).toBe('"v1"');
    expect(command?.body).toEqual({ roles: ['ROM'], branchIds: ['CN-Q1', 'CN-Q3'] });
    expect(calls.filter((c) => c.path === '/branches')).toHaveLength(2);
  });

  it('HT-02: hướng dẫn thay người phụ trách nếu chi nhánh đã có quản lý', async () => {
    setup('/tai-khoan', (m, p) => m === 'POST' && p.endsWith('/role-assignments')
      ? Response.json({ status: 422, code: 'GUARD_FAILED', errors: [{ code: 'BRANCH_MANAGER_EXISTS', target: 'branchIds' }] }, { status: 422 }) : undefined);
    const row = within((await screen.findByText('Phạm Long')).closest('tr')!);
    await userEvent.click(row.getByRole('button', { name: 'Gán vai trò' }));
    await userEvent.click(screen.getByLabelText('Chi nhánh Quận 3'));
    await userEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText(/chọn Gán quản lý/)).toBeInTheDocument();
  });

  it('HT-04: tìm quản lý ở trang tiếp theo và gửi mã tài khoản với phiên bản chi nhánh', async () => {
    const branch = { id: 'CN-Q1', name: 'Chi nhánh Quận 1', address: 'Quận 1', phone: '0900000001', manager: null, status: 'INACTIVE', version: 3, etag: '"v3"' };
    const calls = setup('/chi-nhanh', (m, p, _, __, query) => {
      if (p === '/branches') return Response.json({ items: [branch] });
      if (p === '/accounts') return Response.json({ items: query.get('page') === '2' ? [{ ...ACCOUNTS[0], id: 'A-1' }] : [ACCOUNTS[1], ME], meta: { total: 21 } });
      if (m === 'PUT' && p.endsWith('/manager')) return Response.json(branch);
      return undefined;
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Gán quản lý' }));
    expect(await screen.findByText(/Không có nhân viên phù hợp/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await screen.findByRole('option', { name: /Phạm Long/ });
    await userEvent.selectOptions(screen.getByLabelText('Quản lý mới'), 'A-1');
    await userEvent.click(screen.getByRole('button', { name: 'Xác nhận gán quản lý' }));
    expect(await screen.findByText('Đã cập nhật quản lý chi nhánh.')).toBeInTheDocument();
    const command = calls.find((c) => c.path === '/branches/CN-Q1/manager');
    expect(command?.headers.get('If-Match')).toBe('"v3"');
    expect(command?.body).toEqual({ staffId: 'A-1' });
  });

  it('HT-04: danh sách chi nhánh và thêm mới', async () => {
    const calls = setup('/chi-nhanh', (m, p) => (m === 'POST' && p === '/branches' ? Response.json({}, { status: 201 }) : undefined));
    expect(await screen.findByText('Chi nhánh Quận 1')).toBeInTheDocument();
    expect(screen.getByText('Phạm Long (NV-0001, 0900000009)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Thêm chi nhánh' }));
    await userEvent.type(screen.getByLabelText(/Tên chi nhánh/), 'Chi nhánh Thủ Đức');
    await userEvent.type(screen.getByLabelText(/Địa chỉ/), 'Thủ Đức');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/branches')?.body).toMatchObject({ name: 'Chi nhánh Thủ Đức', address: 'Thủ Đức' }));
  });

  it('HT-04: ngưng hoạt động gửi If-Match', async () => {
    const calls = setup('/chi-nhanh', (m) => (m === 'PATCH' ? Response.json({}) : undefined));
    const row = (await screen.findByText('Chi nhánh Quận 1')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Ngưng hoạt động' }));
    await waitFor(() => {
      const c = calls.find((x) => x.method === 'PATCH');
      expect(c?.body).toEqual({ status: 'INACTIVE' });
      expect(c?.headers.get('If-Match')).toBe('"v1"');
    });
  });

  it('HT-04: mở hoạt động chi nhánh chưa có quản lý vận hành bị chặn và hiện lý do', async () => {
    setup('/chi-nhanh', (m) => (m === 'PATCH'
      ? Response.json({ type: 'about:blank', title: 'Chi nhánh chưa có quản lý vận hành', status: 422, code: 'GUARD_FAILED', errors: [{ code: 'BRANCH_WITHOUT_MANAGER', target: 'managers' }] }, { status: 422, headers: { 'Content-Type': 'application/problem+json' } })
      : undefined));
    const row = (await screen.findByText('Chi nhánh Quận 1')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Ngưng hoạt động' }));
    expect(await screen.findByText('Chi nhánh đang hoạt động phải có ít nhất một quản lý vận hành')).toBeInTheDocument();
  });

  it.each(['vnpay', 'email', 'llm'])('không gọi API cấu hình chưa hỗ trợ cho %s', async (provider) => {
    const calls = setup('/dich-vu/' + provider);
    expect(await screen.findByText(/Chưa hỗ trợ lưu cấu hình/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kiểm tra kết nối' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith('/integrations/'))).toBe(false);
  });

  it('HT-07: không hiển thị khóa bí mật, để trống thì không gửi, kiểm tra kết nối hiện kết quả', async () => {
    vi.stubEnv('MODE', 'demo');
    const cfg = { provider: 'vnpay', enabled: true, version: 1, merchantCode: 'VEHICLEOPS', ipnUrl: 'http://x/ipn', environment: 'SANDBOX', secretKeySet: true, updatedAt: null, lastTest: null };
    const calls = setup('/dich-vu/vnpay', (m, p) => {
      if (p === '/integrations/vnpay' && m === 'GET') return Response.json(cfg, { headers: { ETag: '"1"' } });
      if (p === '/integrations/vnpay' && m === 'PUT') return Response.json(cfg);
      if (p === '/integrations/vnpay/test') return Response.json({ provider: 'vnpay', ok: false, testedAt: '', checks: [{ code: 'CONFIG_COMPLETE', ok: true }, { code: 'ENVIRONMENT_REACHABLE', ok: false, detail: 'Không kết nối' }] });
      return undefined;
    });
    expect(await screen.findByDisplayValue('VEHICLEOPS')).toBeInTheDocument();
    expect(screen.getByLabelText('Khóa bí mật')).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT');
      expect(put?.body).not.toHaveProperty('secretKey');
      expect(put?.headers.get('If-Match')).toBe('"1"');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra kết nối' }));
    expect(await screen.findByText('Kết nối chưa đạt')).toBeInTheDocument();
    expect(screen.getByText(/Kết nối được môi trường: Không kết nối/)).toBeInTheDocument();
  });

  it('HT-07: nhập khóa mới thì gửi đi và lỗi trường hiện dưới ô', async () => {
    vi.stubEnv('MODE', 'demo');
    const cfg = { provider: 'vnpay', enabled: true, version: 1, merchantCode: 'VEHICLEOPS', ipnUrl: 'http://x/ipn', environment: 'SANDBOX', secretKeySet: false };
    const calls = setup('/dich-vu/vnpay', (m, p) => {
      if (p === '/integrations/vnpay' && m === 'GET') return Response.json(cfg, { headers: { ETag: '"1"' } });
      if (m === 'PUT') return Response.json({ status: 400, code: 'VALIDATION_ERROR', errors: [{ field: 'secretKey', code: 'TOO_SHORT' }] }, { status: 400 });
      return undefined;
    });
    fireEvent.change(await screen.findByLabelText('Khóa bí mật'), { target: { value: 'abc' } });
    await userEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ secretKey: 'abc' }));
    expect(await screen.findByText(/quá ngắn|ít nhất/i)).toBeInTheDocument();
  });

  it('HT-08, HT-09: có trường riêng theo dịch vụ', async () => {
    vi.stubEnv('MODE', 'demo');
    setup('/dich-vu/email', (_m, p) => (p === '/integrations/email' ? Response.json({ provider: 'email', enabled: true, version: 1, host: 'smtp.x.vn', port: 587, username: '', fromAddress: 'a@x.vn', useTls: true, passwordSet: true }, { headers: { ETag: '"1"' } }) : undefined));
    expect(await screen.findByDisplayValue('smtp.x.vn')).toBeInTheDocument();
    expect(screen.getByLabelText('Mật khẩu')).toHaveValue('');
  });

  it('HT-10: lọc đúng loại văn bản của máy chủ và dịch hành động công bố', async () => {
    setup('/nhat-ky', (_m, p, _b, _h, q) => p === '/audit-events' ? Response.json({
      items: q.get('entityType') === 'PolicyVersion' ? [{ at: '2026-12-01T03:00:00Z', entityType: 'PolicyVersion', entityId: 'VB-1', transition: 'PUBLISH', from: 'draft', to: 'published', actor: 'NV-2', actorRole: 'DIRECTOR' }] : [],
    }) : undefined);
    await userEvent.selectOptions(await screen.findByLabelText('Loại đối tượng'), 'Văn bản điều khoản');
    expect(await screen.findByText('Công bố')).toBeInTheDocument();
    expect(screen.getByText('Giám đốc')).toBeInTheDocument();
    expect(screen.getByText('Nháp → Đã công bố')).toBeInTheDocument();
  });

  it('HT-10 phân biệt giao xe và hai quyết định về biên bản bị phản đối', async () => {
    setup('/nhat-ky', (_m, p) => p === '/audit-events' ? Response.json({
      items: ['HANDOVER', 'CONFIRM_WITH_OBJECTION', 'REQUEST_REVISION'].map((transition, index) => ({
        at: '2026-12-01T03:00:00.000Z', entityType: index ? 'Inspection' : 'RentalOrder', entityId: String(index),
        transition, from: null, to: null, actor: null, actorRole: null,
      })), meta: { total: 3 },
    }) : undefined);
    expect(await screen.findByText('Giao xe')).toBeInTheDocument();
    expect(screen.getByText('Xác nhận biên bản có phản đối')).toBeInTheDocument();
    expect(screen.getByText('Yêu cầu lập lại biên bản')).toBeInTheDocument();
  });

  it('HT-10: nhật ký chỉ đọc, lọc theo loại, nhãn tiếng Việt', async () => {
    setup('/nhat-ky', (_m, p, _b, _h, q) => {
      if (p !== '/audit-events') return undefined;
      const all = [
        { at: '2026-12-01T03:00:00.000Z', entityType: 'Account', entityId: 'NV-0004', transition: 'LOCK', from: 'ACTIVE', to: 'LOCKED', actor: 'NV-0003', actorName: 'Đặng Quân', actorRole: 'IT_ADMIN' },
        { at: '2026-12-02T03:00:00.000Z', entityType: 'Integration', entityId: 'vnpay', transition: '-', from: null, to: 'đổi: ipnUrl', actor: 'NV-0003', actorName: 'Đặng Quân', actorRole: 'IT_ADMIN' },
      ].filter((e) => !q.get('entityType') || e.entityType === q.get('entityType'));
      return Response.json({ items: all, meta: { total: all.length } });
    });
    expect(await screen.findByText('Khóa tài khoản')).toBeInTheDocument();
    expect(screen.getAllByText('Đặng Quân (NV-0003)').length).toBe(2);
    expect(screen.getAllByText('Quản trị hệ thống').length).toBeGreaterThan(0);
    expect(screen.getByText('Cập nhật cấu hình')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Loại đối tượng'), 'Account');
    await waitFor(() => expect(screen.queryByText('Cập nhật cấu hình')).toBeNull());
    expect(screen.queryByRole('button', { name: /Lưu|Sửa|Xóa/ })).toBeNull();
  });
});
