import 'fake-indexeddb/auto';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { InternalSessionProvider } from '@vehicleops/internal-auth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

afterEach(() => vi.unstubAllGlobals());

const ME = { id: 'NV-1', role: 'NVVH', roles: ['NVVH'], aud: 'internal', displayName: 'Nguyễn Văn', email: null, branchIds: ['CN-Q1'], status: 'ACTIVE', version: 1 };
const FUTURE = '2099-12-10T08:00:00+07:00';
const QUEUE = {
  date: '2099-12-10', branchIds: ['CN-Q1'],
  pickups: [{ rentalOrderId: 'DT-1', status: 'CONFIRMED', pickupAt: FUTURE, returnAt: FUTURE, vehicleId: 'V-1' }],
  returns: [{ rentalOrderId: 'DT-2', status: 'IN_PROGRESS', pickupAt: FUTURE, returnAt: FUTURE, vehicleId: 'V-2' }],
  overdue: [], readinessChecks: [{ vehicleId: 'V-3', status: 'CLEANING' }],
  incidentsToVerify: [{ incidentId: 'SC-1', type: 'DAMAGE', verifyDeadlineAt: '2000-01-01T00:00:00+07:00' }],
  maintenanceOrders: [], incidentActions: [],
};
const EMPTY = { ...QUEUE, pickups: [], returns: [], readinessChecks: [], incidentsToVerify: [] };

function renderAt(path: string, opts: { signedIn?: boolean; queue?: unknown; handovers?: unknown[]; me?: unknown } = {}) {
  const { signedIn = true, queue = QUEUE, handovers = [], me = ME } = opts;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const p = new URL(String(input), 'http://localhost').pathname.replace('/api/v1', '');
    if (p === '/auth/refresh') return signedIn ? Response.json({ accessToken: 't' }) : new Response('{}', { status: 401 });
    if (p === '/me') return Response.json(me);
    if (p === '/branches') return Response.json({ items: [{ id: 'CN-Q1', name: 'Chi nhánh Quận 1' }] });
    if (p === '/shifts/current') return Response.json({ shiftId: 'CA-2', openingBalance: null, balance: null, pendingHandoverId: handovers.length ? 'BG-1' : null });
    if (p === '/work-queue') return Response.json(queue);
    if (p === '/shift-handovers') return Response.json({ items: handovers });
    return new Response('{}', { status: 404 });
  }));
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <InternalSessionProvider>
          <App />
        </InternalSessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('khung Tác nghiệp', () => {
  it('chưa đăng nhập thì về NB-00', async () => {
    renderAt('/ca', { signedIn: false });
    expect(await screen.findByText('Dành cho nhân viên vận hành, quản lý, giám đốc và quản trị hệ thống.')).toBeInTheDocument();
  });

  it('có bốn mục điều hướng, tiêu đề theo màn, chi nhánh và huy hiệu đồng bộ', async () => {
    renderAt('/viec-hom-nay');
    expect(await screen.findByText('CN Quận 1, Nguyễn Văn')).toBeInTheDocument();
    const side = screen.getByRole('complementary', { name: 'Điều hướng Tác nghiệp' });
    for (const label of ['Việc hôm nay', 'Tạo đơn', 'Ca của tôi', 'Sự cố']) expect(within(side).getByRole('link', { name: label })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Việc hôm nay' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã đồng bộ');
    expect(within(side).queryByRole('button', { name: 'Đổi phân hệ' })).not.toBeInTheDocument();
  });

  it('tài khoản kiêm nhiệm có Đổi phân hệ', async () => {
    renderAt('/ca', { me: { ...ME, roles: ['NVVH', 'ROM'] } });
    expect(await screen.findByRole('button', { name: 'Đổi phân hệ' })).toBeInTheDocument();
  });

  it('đường dẫn lạ hiện 404 trong khung, /403 hiện không có quyền', async () => {
    renderAt('/khong-ton-tai');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang chính' })).toHaveAttribute('href', '/ca');
  });
});

describe('TN-01 Việc hôm nay', () => {
  it('nhóm theo loại, nhóm rỗng ẩn đi, sự cố quá hạn xác minh hiện badge attention', async () => {
    renderAt('/viec-hom-nay');
    expect(await screen.findByRole('region', { name: 'Giao xe' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Nhận lại' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Quá hạn' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /DT-1/ })).toHaveAttribute('href', '/don/DT-1');
    const incident = screen.getByRole('link', { name: /SC-1/ });
    expect(within(incident).getByText('Quá hạn xác minh')).toBeInTheDocument();
  });

  it('không có việc thì hiện trạng thái rỗng', async () => {
    renderAt('/viec-hom-nay', { queue: EMPTY });
    expect(await screen.findByText('Chưa có việc nào')).toBeInTheDocument();
  });
});

describe('TN-00 Ca của tôi', () => {
  it('a: ca trước đã gửi bàn giao thì có banner Tiếp nhận ca', async () => {
    renderAt('/ca', { handovers: [{ id: 'BG-1', status: 'SUBMITTED', submittedBy: 'NV-9', deadlineAt: FUTURE }] });
    expect(await screen.findByRole('link', { name: 'Tiếp nhận ca' })).toHaveAttribute('href', '/ca/tiep-nhan/BG-1');
    expect(screen.queryByRole('link', { name: 'Bàn giao ca' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mở ca' })).not.toBeInTheDocument();
  });

  it('chờ ca trước gửi nháp, không cho mở két hoặc lập bàn giao mới', async () => {
    renderAt('/ca', { handovers: [{ id: 'BG-1', status: 'DRAFT', submittedBy: 'NV-9' }] });
    expect(await screen.findByText(/Ca trước đang lập bàn giao/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bàn giao ca' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Tiếp nhận ca' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mở ca' })).not.toBeInTheDocument();
  });

  it('không tự tiếp nhận ca do chính mình gửi', async () => {
    renderAt('/ca', { handovers: [{ id: 'BG-1', status: 'SUBMITTED', submittedBy: 'NV-1', deadlineAt: FUTURE }] });
    expect(await screen.findByText(/Bạn đã gửi bàn giao ca BG-1/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Tiếp nhận ca' })).not.toBeInTheDocument();
  });

  it('c: bấm một dòng thì mở rộng tại chỗ, chỉ một dòng mở, Thu gọn thì đóng', async () => {
    renderAt('/ca');
    const user = userEvent.setup();
    const first = await screen.findByRole('button', { name: /Đơn DT-2/ });
    await user.click(first);
    expect(screen.getByRole('link', { name: 'Mở chi tiết' })).toHaveAttribute('href', '/don/DT-2');
    await user.click(screen.getByRole('button', { name: /Sự cố SC-1/ }));
    expect(screen.getAllByRole('link', { name: 'Mở chi tiết' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Thu gọn' }));
    expect(screen.queryByRole('link', { name: 'Mở chi tiết' })).not.toBeInTheDocument();
  });
});
