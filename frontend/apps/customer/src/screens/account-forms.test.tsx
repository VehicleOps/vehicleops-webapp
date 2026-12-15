import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ME, renderApp, stubApi, withSession, type Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

/** Như `withSession`, nhưng lệnh ghi tới `/me` đi qua handler của ca kiểm tra trước (withSession trả lời mọi yêu cầu `/me`). */
const session = (handler: Handler): Handler => (req) => (req.method === 'GET' ? withSession(handler)(req) : handler(req) ?? withSession(handler)(req));

describe('KH-18 Chỉnh sửa thông tin', () => {
  it('b: số điện thoại sai định dạng thì báo lỗi tại trường và không gọi API', async () => {
    const calls = stubApi(withSession(() => undefined));
    renderApp('/tai-khoan/sua');
    const phone = await screen.findByLabelText(/^Số điện thoại/);
    const user = userEvent.setup();
    await user.clear(phone);
    await user.type(phone, '123');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('d: lưu gửi If-Match từ ETag đã đọc rồi báo đã lưu', async () => {
    const calls = stubApi(session(({ method, url }) => {
      if (method === 'PATCH' && url.pathname.endsWith('/me')) return { body: { ...ME, displayName: 'Khách hàng 1' }, headers: { ETag: '"v2"' } };
      return undefined;
    }));
    renderApp('/tai-khoan/sua');
    await screen.findByLabelText(/^Số điện thoại/);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã lưu thông tin.')).toBeInTheDocument();
    const patch = calls.find((c) => c.method === 'PATCH');
    expect(patch?.headers.get('If-Match')).toBe('"v1"');
  });

  it('c: email đã dùng (409) hiện banner', async () => {
    stubApi(session(({ method, url }) => {
      if (method === 'PATCH' && url.pathname.endsWith('/me')) return { status: 409, body: { status: 409, code: 'CONFLICT' } };
      return undefined;
    }));
    renderApp('/tai-khoan/sua');
    await screen.findByLabelText(/^Số điện thoại/);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Email hoặc số điện thoại này đã được dùng cho tài khoản khác.')).toBeInTheDocument();
  });
});

describe('KH-19 Đổi mật khẩu', () => {
  async function fill(current: string, next: string, again: string) {
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/^Mật khẩu hiện tại/), current);
    await user.type(screen.getByLabelText(/^Mật khẩu mới/), next);
    await user.type(screen.getByLabelText(/^Nhập lại mật khẩu mới/), again);
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
  }

  it('c: mật khẩu mới dưới 8 ký tự hoặc nhập lại không khớp thì không gọi API', async () => {
    const calls = stubApi(withSession(() => undefined));
    renderApp('/tai-khoan/mat-khau');
    await fill('cu-mat-khau', 'ngan', 'khac');
    expect(await screen.findByText('Mật khẩu cần có ít nhất 8 ký tự.')).toBeInTheDocument();
    expect(screen.getByText('Mật khẩu nhập lại chưa khớp.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/me/password')).toBe(false);
  });

  it('b: sai mật khẩu hiện tại (422) hiện lỗi tại ô hiện tại', async () => {
    stubApi(withSession(({ method, url }) => {
      if (method === 'POST' && url.pathname.endsWith('/me/password')) {
        return { status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code: 'CURRENT_PASSWORD_INCORRECT', target: 'currentPassword' }] } };
      }
      return undefined;
    }));
    renderApp('/tai-khoan/mat-khau');
    await fill('sai-mat-khau', 'mat-khau-moi-1', 'mat-khau-moi-1');
    expect(await screen.findByText('Mật khẩu hiện tại chưa đúng.')).toBeInTheDocument();
  });

  it('d: thành công báo đã đăng xuất khỏi thiết bị khác', async () => {
    const calls = stubApi(withSession(({ method, url }) => (method === 'POST' && url.pathname.endsWith('/me/password') ? { status: 204 } : undefined)));
    renderApp('/tai-khoan/mat-khau');
    await fill('mat-khau-cu-1', 'mat-khau-moi-1', 'mat-khau-moi-1');
    expect(await screen.findByText('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/me/password')?.body).toEqual({ currentPassword: 'mat-khau-cu-1', newPassword: 'mat-khau-moi-1' });
  });
});

describe('KH-20 Khôi phục mật khẩu', () => {
  it('giữ biểu mẫu và báo lỗi khi máy chủ từ chối thông tin nhập', async () => {
    stubApi(({ url }) => url.pathname.endsWith('/auth/password-reset')
      ? { status: 400, body: { status: 400, code: 'VALIDATION_ERROR', errors: [{ field: 'identifier', code: 'TOO_LONG' }] } }
      : undefined);
    renderApp('/quen-mat-khau');
    const input = await screen.findByLabelText(/^Email hoặc số điện thoại/);
    await userEvent.type(input, 'test@example.com');
    await userEvent.click(screen.getByRole('button', { name: /Gửi liên kết/ }));
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    expect(input).toHaveValue('test@example.com');
  });

  it('b: luôn hiện cùng thông báo dù tài khoản có tồn tại hay không', async () => {
    stubApi(({ url }) => (url.pathname.endsWith('/auth/password-reset') ? { status: 202, body: {} } : undefined));
    renderApp('/quen-mat-khau');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/^Email hoặc số điện thoại/), 'khong-ton-tai@example.com');
    await user.click(screen.getByRole('button', { name: /Gửi liên kết/ }));
    expect(await screen.findByText(/Nếu thông tin này thuộc một tài khoản/)).toBeInTheDocument();
    expect(screen.getByText('Đã tiếp nhận yêu cầu')).toBeInTheDocument();
  });

  it('d: token hết hạn thì báo liên kết không còn hiệu lực', async () => {
    stubApi(({ url }) => (url.pathname.endsWith('/password-reset/confirm')
      ? { status: 400, body: { status: 400, code: 'VALIDATION_ERROR', errors: [{ field: 'token', code: 'EXPIRED' }] } }
      : undefined));
    renderApp('/dat-lai-mat-khau/het-han');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/^Mật khẩu mới/), 'mat-khau-moi-1');
    await user.type(screen.getByLabelText(/^Nhập lại mật khẩu mới/), 'mat-khau-moi-1');
    await user.click(screen.getByRole('button', { name: 'Đặt mật khẩu' }));
    expect(await screen.findByText('Liên kết đặt lại mật khẩu không còn hiệu lực. Hãy yêu cầu liên kết mới.')).toBeInTheDocument();
  });

  it('e: đặt mật khẩu mới thành công', async () => {
    const calls = stubApi(({ url }) => (url.pathname.endsWith('/password-reset/confirm') ? { status: 204 } : undefined));
    renderApp('/dat-lai-mat-khau/token-tot');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/^Mật khẩu mới/), 'mat-khau-moi-1');
    await user.type(screen.getByLabelText(/^Nhập lại mật khẩu mới/), 'mat-khau-moi-1');
    await user.click(screen.getByRole('button', { name: 'Đặt mật khẩu' }));
    expect(await screen.findByText('Mật khẩu mới đã được lưu. Hãy đăng nhập bằng mật khẩu mới.')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/confirm'))?.body).toEqual({ token: 'token-tot', newPassword: 'mat-khau-moi-1' });
  });
});
