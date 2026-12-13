import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { InternalSessionProvider } from '@vehicleops/internal-auth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

afterEach(() => vi.unstubAllGlobals());

const ME = { id: 'NV-0002', role: 'GIAM_DOC', roles: ['GIAM_DOC'], aud: 'internal', displayName: 'Trần Hùng', email: null, branchIds: ['CN-Q1'], status: 'ACTIVE', version: 1 };
interface Call { method: string; path: string; url: URL; body: unknown; headers: Headers }
type Handler = (c: Call) => { status?: number; body?: unknown; headers?: Record<string, string> } | undefined;

function setup(path: string, handler: Handler = () => undefined, signedIn = true) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const p = url.pathname.replace('/api/v1', '');
    const call: Call = { method: init?.method ?? 'GET', path: p, url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined, headers: new Headers(init?.headers) };
    calls.push(call);
    let out: ReturnType<Handler>;
    if (p === '/auth/refresh') out = signedIn ? { body: { accessToken: 't' } } : { status: 401, body: {} };
    else if (p === '/me') out = { body: ME };
    else if (p === '/branches') out = { body: { items: [{ id: 'CN-Q1', name: 'Chi nhánh Quận 1' }] } };
    else out = handler(call);
    const res = out ?? { status: 404, body: { status: 404 } };
    return new Response(JSON.stringify(res.body ?? {}), { status: res.status ?? 200, headers: { 'Content-Type': 'application/json', ...res.headers } });
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <InternalSessionProvider>
          <App />
        </InternalSessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

const P = (key: string, value: number, extra: Record<string, unknown> = {}) => ({ key, group: 'BUSINESS', value, unit: 'gio', min: 1, max: 72, valueType: 'NUMBER', version: 1, ...extra });
const params = [P('H', 24), P('G', 30, { unit: 'phut', min: 0, max: 60 }), P('M', 4, { min: 1, max: 12 }), P('X', 24, { min: 12, max: 72 }),
  P('THETA', 0.3, { group: 'AI', unit: '', min: 0.1, max: 0.9 }), P('RP01_ENABLED', 1, { group: 'AI', unit: '', min: 0, max: 1, valueType: 'BOOLEAN' })];

describe('khung và điều hướng', () => {
  it('chưa đăng nhập thì về NB-00', async () => {
    setup('/tham-so', undefined, false);
    expect(await screen.findByText('Dành cho nhân viên vận hành, quản lý, giám đốc và quản trị hệ thống.')).toBeInTheDocument();
  });
  it('đường dẫn lạ hiện 404 và /403 hiện không có quyền, trong khung có thanh bên hai mục', async () => {
    setup('/khong-ton-tai');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang chính' })).toHaveAttribute('href', '/tham-so');
    expect(within(screen.getByRole('complementary', { name: 'Thanh bên Quản trị chính sách' })).getByRole('link', { name: 'Báo cáo' })).toBeInTheDocument();
  });
});

describe('GD-01, GD-02 tham số', () => {
  const h: Handler = (c) => {
    if (c.path === '/policy-parameters') return { body: params };
    const one = params.find((p) => c.path === `/policy-parameters/${p.key}`);
    if (one && c.method === 'GET') return { body: one, headers: { ETag: `"${one.key}-1"` } };
    if (one && c.method === 'PUT') return { body: { ...one, value: (c.body as { value: number }).value } };
    return undefined;
  };

  it('ngoài miền chặn lưu và đánh dấu ô; sửa hợp lệ gửi giá trị, ngày hiệu lực và If-Match', async () => {
    const calls = setup('/tham-so', h);
    const user = userEvent.setup();
    const input = await screen.findByLabelText(/Giá trị: Mốc hủy được hoàn/);
    await user.clear(input);
    await user.type(input, '100');
    expect(await screen.findByText(/Giá trị phải từ 1 đến 72 giờ/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    await user.clear(input);
    await user.type(input, '48');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText(/Đã lưu, áp dụng cho đơn tạo sau thời điểm hiệu lực/)).toBeInTheDocument();
    const put = calls.find((c) => c.method === 'PUT');
    expect(put?.path).toBe('/policy-parameters/H');
    expect(put?.body).toMatchObject({ value: 48 });
    expect(put?.headers.get('If-Match')).toBe('"H-1"');
  });

  it('M không nhỏ hơn X bị chặn ngay ở giao diện', async () => {
    setup('/tham-so', h);
    const user = userEvent.setup();
    const m = await screen.findByLabelText(/Giá trị: Trễ quá mốc này thì tính thêm/);
    await user.clear(m);
    await user.type(m, '12');
    const x = screen.getByLabelText(/Giá trị: Trễ quá mốc này mà không/);
    await user.clear(x);
    await user.type(x, '12');
    expect(await screen.findAllByText(/phải nhỏ hơn mốc xử lý như mất xe/)).not.toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
  });

  it('API trả ràng buộc chéo thì hiện thông báo tại đúng ô', async () => {
    setup('/tham-so', (c) => (c.method === 'PUT' ? { status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code: 'CROSS_CONSTRAINT', target: 'G', limit: 120 }] } } : h(c)));
    const user = userEvent.setup();
    const g = await screen.findByLabelText(/Giá trị: Ân hạn trả xe trễ/);
    await user.clear(g);
    await user.type(g, '60');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText(/không được vượt khoảng đệm quay vòng \(120 phút\)/)).toBeInTheDocument();
  });

  it('phiên bản đã đổi giữa chừng thì báo xung đột và không ghi', async () => {
    const calls = setup('/tham-so', (c) => (c.path === '/policy-parameters/H' && c.method === 'GET' ? { body: { ...params[0], version: 2 }, headers: { ETag: '"H-2"' } } : h(c)));
    const user = userEvent.setup();
    const input = await screen.findByLabelText(/Giá trị: Mốc hủy được hoàn/);
    await user.clear(input);
    await user.type(input, '48');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText(/vừa được cập nhật bởi người khác/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('GD-02 hiện tham số AI với công tắc bật tắt, không lẫn tham số khác', async () => {
    setup('/tham-so-ai', h);
    expect(await screen.findByLabelText(/Giá trị: Ngưỡng rủi ro chuyển đơn/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Dùng đề xuất AI cho phương án sự cố/ })).toBeChecked();
    expect(screen.queryByLabelText(/Giá trị: Mốc hủy/)).not.toBeInTheDocument();
  });

  it('ghi nhiều tham số, chỉ thử lại phần chưa lưu khi có lỗi', async () => {
    let failed = false;
    const calls = setup('/tham-so', (c) => {
      if (c.path === '/policy-parameters/G' && c.method === 'PUT' && !failed) {
        failed = true;
        return { status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code: 'CROSS_CONSTRAINT', target: 'G' }] } };
      }
      return h(c);
    });
    const user = userEvent.setup();
    const first = await screen.findByLabelText(/Giá trị: Mốc hủy/);
    const second = screen.getByLabelText(/Giá trị: Ân hạn/);
    await user.clear(first);
    await user.type(first, '48');
    await user.clear(second);
    await user.type(second, '60');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText(/Các thay đổi còn lại chưa được xác nhận/)).toBeInTheDocument();
    expect(second).toHaveValue(60);
    await user.clear(second);
    await user.type(second, '20');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText(/Đã lưu, áp dụng/)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.path)).toEqual(['/policy-parameters/H', '/policy-parameters/G', '/policy-parameters/G']);
  });

  it('đọc đúng tên và đơn vị các tham số từ API thật', async () => {
    setup('/tham-so', (c) => c.path === '/policy-parameters' ? { body: [
      P('COMPLAINT_WINDOW_DAYS', 7, { unit: 'ngay' }), P('ONE_WAY_FEE', 0, { unit: 'vnd', min: 0 }),
      P('HANDOVER_ACK_MINUTES', 20), P('DOCUMENT_RETENTION_DAYS', 400), P('HOLDBACK_DAYS', 15),
      P('HOLDBACK_RATE', 30), P('BUFFER_MINUTES', 60),
    ] } : undefined);
    expect(await screen.findByLabelText(/Giá trị: Hạn khiếu nại/)).toHaveValue(7);
    expect(screen.getByLabelText(/Giá trị: Phí trả xe khác chi nhánh/)).toHaveValue(0);
    expect(screen.getByText('đồng')).toBeInTheDocument();
    expect(screen.queryByText(/Tham số khác/)).not.toBeInTheDocument();
  });
});

describe('GD-03 điều khoản', () => {
  it('giữ bản nháp khi bước phát hành bị từ chối, không tạo lặp', async () => {
    const calls = setup('/dieu-khoan', (c) => {
      if (c.path === '/terms-versions' && c.method === 'GET') return { body: [] };
      if (c.path === '/terms-versions' && c.method === 'POST') return { status: 201, body: { id: 'doc:2', etag: '"v1"' } };
      if (c.path === '/terms-versions/doc:2/publish') return { status: 412, body: { status: 412, code: 'VERSION_CONFLICT' } };
      return undefined;
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Soạn phiên bản mới' }));
    await user.selectOptions(screen.getByLabelText('Loại văn bản'), 'MARKETING');
    await user.type(screen.getByLabelText(/Nội dung/), 'Đồng ý nhận thông tin về chương trình ưu đãi.');
    await user.click(screen.getByRole('button', { name: 'Phát hành' }));
    const dialog = screen.getByRole('dialog', { name: 'Phát hành phiên bản này?' });
    await user.click(within(dialog).getByRole('button', { name: 'Phát hành' }));
    expect(await screen.findByText(/Đã lưu nháp. Hãy đóng/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu nháp' })).toBeDisabled();
    const created = calls.filter((c) => c.method === 'POST' && c.path === '/terms-versions');
    expect(created).toHaveLength(1);
    expect(created[0]?.body).toMatchObject({ kind: 'MARKETING' });
    expect(calls.find((c) => c.path.endsWith('/publish'))?.headers.get('If-Match')).toBe('"v1"');
  });
  const terms = [{ id: 'TV-2.1', kind: 'RENTAL_TERMS', version: '2.1', status: 'CURRENT', effectiveFrom: '2026-10-01' }];
  it('liệt kê phiên bản, chặn ngày quá khứ, lưu nháp gửi nội dung', async () => {
    const calls = setup('/dieu-khoan', (c) => {
      if (c.path === '/terms-versions' && c.method === 'GET') return { body: terms };
      if (c.path === '/terms-versions' && c.method === 'POST') return { status: 201, body: { id: 'TV-2.2' } };
      return undefined;
    });
    const user = userEvent.setup();
    expect(await screen.findByText('Hiện hành')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Soạn phiên bản mới' }));
    const drawer = await screen.findByRole('dialog', { name: 'Soạn phiên bản mới' }).catch(() => document.body);
    await user.type(within(drawer).getByLabelText(/Nội dung/), 'Nội dung điều khoản mới dài đủ hai mươi');
    const date = within(drawer).getByLabelText(/Hiệu lực từ/);
    await user.clear(date);
    await user.type(date, '2020-01-01');
    expect(await within(drawer).findByText('Ngày hiệu lực không được ở quá khứ.')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Lưu nháp' })).toBeDisabled();
    await user.clear(date);
    await user.type(date, '2099-01-01');
    expect(within(drawer).getByRole('button', { name: 'Phát hành' })).toBeDisabled();
    await user.click(within(drawer).getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/terms-versions')?.body).toEqual({ kind: 'RENTAL_TERMS', content: 'Nội dung điều khoản mới dài đủ hai mươi', effectiveFrom: '2099-01-01' }));
  });
  it('phát hành qua hộp thoại danger, tạo rồi phát hành với If-Match', async () => {
    const calls = setup('/dieu-khoan', (c) => {
      if (c.path === '/terms-versions' && c.method === 'GET') return { body: terms };
      if (c.path === '/terms-versions' && c.method === 'POST') return { status: 201, body: { id: 'TV-2.2' }, headers: { ETag: '"t1"' } };
      if (c.path === '/terms-versions/TV-2.2/publish') return { body: {} };
      return undefined;
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Soạn phiên bản mới' }));
    const drawer = await screen.findByRole('dialog', { name: 'Soạn phiên bản mới' }).catch(() => document.body);
    await user.type(within(drawer).getByLabelText(/Nội dung/), 'Nội dung điều khoản mới dài đủ hai mươi');
    await user.click(within(drawer).getByRole('button', { name: 'Phát hành' }));
    const dialog = await screen.findByRole('dialog', { name: 'Phát hành phiên bản này?' }).catch(() => null);
    const confirm = (dialog ? within(dialog) : screen).getAllByRole('button', { name: 'Phát hành' }).at(-1)!;
    await user.click(confirm);
    expect(await screen.findByText(/Đã phát hành phiên bản mới/)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/publish'))?.headers.get('If-Match')).toBe('"t1"');
  });
});

describe('GD-04 lịch sử thay đổi', () => {
  it('nhận trang sự kiện phát hành, đối chiếu phiên bản và tên người thực hiện', async () => {
    const calls = setup('/lich-su', (c) => {
      if (c.path === '/policy-parameters') return { body: [] };
      if (c.path === '/terms-versions') return { body: [{ id: 'doc:2', kind: 'IDENTITY_DOCUMENTS', version: '2', effectiveFrom: null }] };
      if (c.path === '/audit-events') return { body: { meta: { total: 21 }, items: [
        { at: '2026-12-06T10:00:00Z', entityType: 'PolicyVersion', entityId: 'doc:2', transition: 'PUBLISH', from: 'draft', to: 'published', actorName: 'Hồ Nam' },
      ] } };
      return undefined;
    });
    expect(await screen.findByText(/Lưu giấy tờ định danh và giấy phép lái xe · Phiên bản 2/)).toBeInTheDocument();
    expect(screen.getByText(/Hồ Nam ·/)).toBeInTheDocument();
    expect(screen.queryByText(/doc:2|published/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(calls.filter((c) => c.path === '/audit-events').at(-1)?.url.searchParams.get('page')).toBe('2');
  });
  it('liệt kê giá trị trước và sau với đơn vị, người đổi, chỉ đọc', async () => {
    const calls = setup('/lich-su', (c) => {
      if (c.path === '/policy-parameters') return { body: params };
      if (c.path === '/audit-events' && c.url.searchParams.has('from')) return { body: { items: [], meta: { total: 0 } } };
      if (c.path === '/audit-events') return { body: { items: [
        { at: '2026-12-05T08:00:00+07:00', entityType: 'PolicyParameter', entityId: 'H', transition: '-', from: '24', to: '48', actor: 'NV-0002' },
        { at: '2026-12-01T08:00:00+07:00', entityType: 'Order', entityId: 'DT-1', transition: 'R01', from: null, to: 'CONFIRMED', actor: 'KH-1' },
      ], meta: { total: 1 } } };
      return undefined;
    });
    const user = userEvent.setup();
    expect(await screen.findByText('24 giờ → 48 giờ')).toBeInTheDocument();
    expect(screen.getByText(/Trần Hùng ·/)).toBeInTheDocument();
    expect(screen.queryByText(/DT-1/)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Từ ngày'), '2026-12-06');
    expect(await screen.findByText('Chưa có thay đổi trong khoảng này')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/audit-events').at(-1)?.url.searchParams.get('from')).toBe('2026-12-06');
    expect(screen.getByRole('link', { name: /Quay lại chính sách/ })).toHaveAttribute('href', '/tham-so');
  });
});

describe('GD-05 báo cáo chỉ xem', () => {
  it('hiện báo cáo vận hành toàn chi nhánh, không có liên kết sang màn thao tác', async () => {
    setup('/bao-cao/van-hanh', (c) => (c.path === '/reports/operations' ? { body: { from: '', to: '', branchIds: ['CN-Q1'], empty: true, kpis: {}, series: [] } } : undefined));
    expect(await screen.findByText('Không có dữ liệu trong kỳ này')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đánh giá dịch vụ' })).toHaveAttribute('href', '/bao-cao/danh-gia');
    expect(screen.queryByRole('link', { name: /Đơn|DT-/ })).not.toBeInTheDocument();
  });
});
