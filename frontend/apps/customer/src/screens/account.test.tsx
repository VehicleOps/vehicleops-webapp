import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRANCHES, VIOS, makeOrder, renderApp, stubApi, withSession } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const list = (items: unknown[]) => ({ items, meta: { total: items.length, page: 1, pageSize: 20 } });
const PUBLIC = ({ url }: { url: URL }) => {
  if (url.pathname.endsWith('/branches')) return { body: BRANCHES };
  if (url.pathname.endsWith('/vehicle-models')) return { body: { items: [VIOS] } };
  if (url.pathname.endsWith('/policy-parameters')) return { body: [{ key: 'H', value: 24, unit: 'HOURS' }] };
  return undefined;
};

describe('KH-00 Trang chủ', () => {
  it('khách vãng lai: có các khối giới thiệu, chính sách đọc từ tham số, không có banner đơn', async () => {
    stubApi(({ url }) => PUBLIC({ url }));
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Thuê xe tự lái dễ dàng' })).toBeInTheDocument();
    const policySection = await screen.findByRole('region', { name: 'Chính sách' });
    expect(await within(policySection).findByText(/Hủy trước giờ nhận xe 24/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Xem đơn' })).not.toBeInTheDocument();
  });

  it('Hỏi đáp: có câu hỏi mở được bằng bàn phím và số liệu lấy từ tham số chính sách', async () => {
    stubApi(({ url }) => PUBLIC({ url }));
    renderApp('/');
    const faq = await screen.findByRole('region', { name: 'Hỏi đáp' });
    const question = within(faq).getByText('Tôi có thể hủy đơn không?');
    expect(question.tagName).toBe('SUMMARY');
    expect(await within(faq).findByText(/Hủy trước giờ nhận xe ít nhất 24/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hỏi đáp' })).toHaveAttribute('href', '#hoi-dap');
  });

  it('KH-00b: đã đăng nhập và đang thuê thì hiện banner Xem đơn', async () => {
    stubApi(withSession((req) => {
      if (req.url.pathname.endsWith('/rental-orders')) return { body: list([makeOrder({ status: 'IN_PROGRESS' })]) };
      return PUBLIC(req);
    }));
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Xem đơn' })).toHaveAttribute('href', '/don');
  });

  it('tìm nhanh với giờ trả trước giờ nhận thì báo lỗi và không chuyển trang', async () => {
    stubApi(({ url }) => PUBLIC({ url }));
    renderApp('/');
    await screen.findByRole('heading', { name: 'Thuê xe tự lái dễ dàng' });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Nhận xe'), '2099-12-12T08:00');
    await user.type(screen.getByLabelText('Trả xe'), '2099-12-10T08:00');
    await user.click(screen.getByRole('button', { name: 'Tìm xe' }));
    expect(screen.getByRole('heading', { name: 'Thuê xe tự lái dễ dàng' })).toBeInTheDocument();
  });
});

describe('KH-17 Hồ sơ tài khoản', () => {
  it('hiện thông tin, liên kết quản lý và đăng xuất về trang chủ', async () => {
    const calls = stubApi(withSession((req) => {
      if (req.url.pathname.endsWith('/auth/logout')) return { status: 204 };
      return PUBLIC(req);
    }));
    renderApp('/tai-khoan');
    expect(await screen.findByText('kh1@vehicleops.local')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Quản lý tài khoản' });
    expect(within(nav).getByRole('link', { name: /Đổi mật khẩu/ })).toHaveAttribute('href', '/tai-khoan/mat-khau');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    expect(await screen.findByRole('heading', { name: 'Thuê xe tự lái dễ dàng' })).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/auth/logout' && c.method === 'POST')).toBe(true);
  });
});

describe('KH-03 Sự đồng ý dữ liệu cá nhân', () => {
  const consent = (over: Record<string, unknown> = {}) => ({
    purpose: 'DATA_PROCESSING', title: 'Xử lý dữ liệu cá nhân', required: true, accepted: true, needsReaccept: false,
    acceptedAt: '2026-10-01T08:00:00+07:00', termsVersion: '2.0', currentTermsVersion: '2.1', ...over,
  });

  function route(items: unknown[], withdraw?: () => { status: number; body: unknown }, requiresAction = false) {
    return stubApi(({ url, method }) => {
      if (url.pathname === '/api/v1/terms-versions/current') return { body: { consentDocuments: [{ purpose: 'DATA_PROCESSING', versionNo: 6, content: 'Bản mới' }] } };
      if (url.pathname === '/api/v1/me/consents' && method === 'POST') return { body: {} };
      if (url.pathname === '/api/v1/auth/refresh') return { body: { accessToken: 't', expiresIn: 900, aud: 'customer' } };
      if (url.pathname === '/api/v1/me') return { body: { id: 'KH-1', role: 'CUSTOMER', roles: ['CUSTOMER'], aud: 'customer', displayName: 'A', email: 'a@x', phone: '0', branchIds: [], status: 'ACTIVE', version: 1 }, headers: { ETag: '"v1"' } };
      if (url.pathname === '/api/v1/me/consents' && method === 'GET') return { body: { items, meta: { requiresAction } } };
      if (url.pathname.includes('/withdraw') && withdraw) return withdraw();
      return undefined;
    });
  }

  it('xác nhận lại đúng phiên bản văn bản đã tải', async () => {
    const calls = route([consent({ needsReaccept: true, currentVersionNo: 6, versionNo: 4 })], undefined, true);
    renderApp('/tai-khoan/dong-y');
    await screen.findByText('Đọc phiên bản 6');
    await userEvent.click(screen.getByRole('button', { name: 'Đồng ý' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/me/consents'))?.body)
      .toEqual({ items: [{ purpose: 'DATA_PROCESSING', versionNo: 6 }] }));
  });

  it('b: có phiên bản mới thì hiện banner Đồng ý phiên bản mới', async () => {
    route([consent({ needsReaccept: true })], undefined, true);
    renderApp('/tai-khoan/dong-y');
    expect(await screen.findByRole('button', { name: 'Đồng ý phiên bản mới' })).toBeInTheDocument();
    expect(screen.getByText('Cần đồng ý lại')).toBeInTheDocument();
  });

  it('c: rút lại bị chặn khi còn đơn hiệu lực, liệt kê mã đơn', async () => {
    route([consent()], () => ({ status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code: 'ACTIVE_ORDERS_EXIST', orderIds: ['DT-002'] }] } }));
    renderApp('/tai-khoan/dong-y');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Rút lại' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Rút lại' }));
    await waitFor(() => expect(screen.getByText(/còn đơn đang có hiệu lực: DT-002/)).toBeInTheDocument());
  });
});
