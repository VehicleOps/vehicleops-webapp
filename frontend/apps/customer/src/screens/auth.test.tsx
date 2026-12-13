import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ME, renderApp, stubApi } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const refreshFails = { status: 401, body: { status: 401, code: 'UNAUTHENTICATED' } };

describe('KH-02 Đăng nhập', () => {
  it('sai thông tin hiện banner chung, không nói sai trường nào', async () => {
    stubApi(({ url }) => {
      if (url.pathname.endsWith('/auth/refresh')) return refreshFails;
      if (url.pathname.endsWith('/auth/login')) return { status: 401, body: { status: 401, code: 'UNAUTHENTICATED' } };
      if (url.pathname.endsWith('/branches')) return { body: { items: [] } };
      return undefined;
    });
    renderApp('/dang-nhap');
    await userEvent.type(await screen.findByLabelText(/^Email hoặc số điện thoại/), 'a@b.vn');
    await userEvent.type(screen.getByLabelText(/^Mật khẩu/), 'sai-mat-khau');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText(/chưa đúng/)).toBeInTheDocument();
  });

  it('429 khoá nút và đếm ngược theo Retry-After', async () => {
    stubApi(({ url }) => {
      if (url.pathname.endsWith('/auth/refresh')) return refreshFails;
      if (url.pathname.endsWith('/auth/login')) {
        return { status: 429, body: { status: 429, code: 'RATE_LIMITED' }, headers: { 'Retry-After': '7' } };
      }
      return undefined;
    });
    renderApp('/dang-nhap');
    await userEvent.type(await screen.findByLabelText(/^Email hoặc số điện thoại/), 'a@b.vn');
    await userEvent.type(screen.getByLabelText(/^Mật khẩu/), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText(/Thử lại sau 7 giây/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeDisabled();
  });

  it('khoá tạm hiện thời điểm mở lại, tài khoản bị khoá hiện hướng dẫn liên hệ cơ sở', async () => {
    stubApi(({ url, body }) => {
      if (url.pathname.endsWith('/auth/refresh')) return refreshFails;
      if (url.pathname.endsWith('/auth/login')) {
        const tmp = (body as { identifier: string }).identifier === 'tam';
        return { status: 403, body: { status: 403, code: 'ACCOUNT_LOCKED', ...(tmp && { lockedUntil: '2026-12-06T08:15:00.000Z' }) } };
      }
      return undefined;
    });
    renderApp('/dang-nhap');
    await userEvent.type(await screen.findByLabelText(/^Email hoặc số điện thoại/), 'tam');
    await userEvent.type(screen.getByLabelText(/^Mật khẩu/), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText(/sau 15:15 06\/12\/2026/)).toBeInTheDocument();
  });

  it('thành công gửi audience=customer và chuyển tới trang đã yêu cầu', async () => {
    const calls = stubApi(({ url }) => {
      if (url.pathname.endsWith('/auth/refresh')) return refreshFails;
      if (url.pathname.endsWith('/auth/login')) return { body: { accessToken: 'tok', expiresIn: 900, aud: 'customer', user: ME } };
      if (url.pathname.endsWith('/me/consents')) return { body: { items: [], meta: { requiresAction: false } } };
      if (url.pathname.endsWith('/me')) return { body: ME };
      return undefined;
    });
    renderApp('/tai-khoan');
    // Chưa đăng nhập: trang cần phiên đẩy về KH-02.
    await userEvent.type(await screen.findByLabelText(/^Email hoặc số điện thoại/), 'kh1@vehicleops.local');
    await userEvent.type(screen.getByLabelText(/^Mật khẩu/), 'Demo@12345');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('heading', { name: 'Tài khoản' })).toBeInTheDocument();
    const login = calls.find((c) => c.path.endsWith('/auth/login'));
    expect(login?.body).toEqual({ identifier: 'kh1@vehicleops.local', password: 'Demo@12345', audience: 'customer' });
    expect(login?.headers.has('Authorization')).toBe(false);
  });
});

describe('KH-01 Đăng ký', () => {
  const terms = { id: 'TV-2.1', kind: 'RENTAL_TERMS', version: '2.1', status: 'CURRENT', effectiveFrom: '2026-10-01', content: 'Điều 1. Bên thuê đồng ý cho cơ sở xử lý dữ liệu cá nhân.' };

  it('đọc được toàn văn điều khoản khi chưa đăng nhập', async () => {
    const calls = stubApi(({ url }) => {
      if (url.pathname.endsWith('/auth/refresh')) return refreshFails;
      if (url.pathname.endsWith('/terms-versions/current')) return { body: terms };
      return undefined;
    });
    renderApp('/dang-ky');
    await userEvent.click(await screen.findByText(/Đọc điều khoản và chính sách dữ liệu/));
    expect(screen.getByText(/Bên thuê đồng ý cho cơ sở xử lý dữ liệu cá nhân/)).toBeVisible();
    expect(calls.find((c) => c.path.endsWith('/terms-versions/current'))?.headers.has('Authorization')).toBe(false);
  });

  it('báo lỗi từng trường và chưa gọi API khi dữ liệu sai', async () => {
    const calls = stubApi(({ url }) => {
      if (url.pathname.endsWith('/auth/refresh')) return refreshFails;
      if (url.pathname.endsWith('/terms-versions/current')) return { body: terms };
      return undefined;
    });
    renderApp('/dang-ky');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Đăng ký' })).toBeEnabled());
    await userEvent.type(screen.getByLabelText(/^Mật khẩu/), 'ngan');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng ký' }));
    expect(await screen.findByText('Chưa nhập họ và tên.')).toBeInTheDocument();
    expect(screen.getByText('Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.')).toBeInTheDocument();
    expect(screen.getByText('Cần đồng ý điều khoản và chính sách dữ liệu để đăng ký.')).toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith('/auth/register'))).toBe(false);
  });

  it('chỉ gửi phiên bản từng mục đã chọn, không tự nhận mục tùy chọn', async () => {
    const docs = [
      { purpose: 'DATA_PROCESSING', title: 'Xử lý dữ liệu', versionNo: 4, required: true, content: 'Nội dung bắt buộc' },
      { purpose: 'MARKETING', title: 'Nhận tin', versionNo: 2, required: false, content: 'Nội dung tùy chọn' },
    ];
    const calls = stubApi(({ url }) => {
      if (url.pathname.endsWith('/auth/refresh')) return refreshFails;
      if (url.pathname.endsWith('/terms-versions/current')) return { body: { ...terms, consentDocuments: docs } };
      if (url.pathname.endsWith('/auth/register')) return { status: 201, body: {} };
      return undefined;
    });
    renderApp('/dang-ky');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Họ và tên/), 'Lê Thảo');
    await user.type(screen.getByLabelText(/Số điện thoại/), '0912345678');
    await user.type(screen.getByLabelText(/Email/), 'thao@example.vn');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'MatKhau-du-dai-1');
    await user.type(screen.getByLabelText(/Nhập lại mật khẩu/), 'MatKhau-du-dai-1');
    expect(screen.getByRole('checkbox', { name: /Nhận tin/ })).not.toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: /Xử lý dữ liệu/ }));
    await user.click(screen.getByRole('button', { name: 'Đăng ký' }));
    expect(await screen.findByText('Đăng ký thành công')).toBeInTheDocument();
    const body = calls.find((c) => c.path.endsWith('/auth/register'))?.body;
    expect(body).toMatchObject({ consents: [{ purpose: 'DATA_PROCESSING', versionNo: 4 }] });
    expect(body).not.toHaveProperty('termsVersion');
  });

  it('409 hiện banner có liên kết Đăng nhập và Quên mật khẩu; gửi kèm phiên bản điều khoản', async () => {
    const calls = stubApi(({ url }) => {
      if (url.pathname.endsWith('/auth/refresh')) return refreshFails;
      if (url.pathname.endsWith('/terms-versions/current')) return { body: terms };
      if (url.pathname.endsWith('/auth/register')) return { status: 409, body: { status: 409, code: 'ACCOUNT_ALREADY_EXISTS' } };
      return undefined;
    });
    renderApp('/dang-ky');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Đăng ký' })).toBeEnabled());
    await userEvent.type(screen.getByLabelText(/Họ và tên/), 'Lê Thảo');
    await userEvent.type(screen.getByLabelText(/Số điện thoại/), '0912345678');
    await userEvent.type(screen.getByLabelText(/Email/), 'thao@example.vn');
    await userEvent.type(screen.getByLabelText(/^Mật khẩu/), 'MatKhau-du-dai-1');
    await userEvent.type(screen.getByLabelText(/Nhập lại mật khẩu/), 'MatKhau-du-dai-1');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Đăng ký' }));
    expect(await screen.findByText(/đã được dùng cho một tài khoản/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'đặt lại mật khẩu' })).toHaveAttribute('href', '/quen-mat-khau');
    expect(calls.find((c) => c.path.endsWith('/auth/register'))?.body).toMatchObject({ termsVersion: '2.1', phone: '0912345678' });
  });
});
