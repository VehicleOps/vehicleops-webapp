import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InternalLoginPage, InternalSessionProvider, RequireRole } from './index';
import type { InternalRole, InternalUser } from './index';

afterEach(() => vi.unstubAllGlobals());

const user = (over: Partial<InternalUser> = {}): InternalUser => ({
  id: 'NV-1', role: 'NVVH', roles: ['NVVH'], aud: 'internal', displayName: 'Nguyễn Văn', email: 'nv@x', branchIds: ['CN-Q1'], status: 'ACTIVE', version: 1, ...over,
});

interface Reply { status?: number; body?: unknown; headers?: Record<string, string> }

function stub(routes: Record<string, (body: unknown) => Reply>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://localhost').pathname.replace('/api/v1', '');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    const out = routes[`${method} ${path}`]?.(body) ?? { status: 404, body: { status: 404, code: 'NOT_FOUND' } };
    const status = out.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(out.body ?? {}), { status, headers: { 'Content-Type': 'application/json', ...out.headers } });
  }));
  return calls;
}

const anonymous = { 'POST /auth/refresh': () => ({ status: 401, body: { status: 401, code: 'UNAUTHENTICATED' } }) };

function renderLogin(appRole: InternalRole = 'NVVH', initial = '/dang-nhap') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <InternalSessionProvider>
        <Routes>
          <Route path="/dang-nhap" element={<InternalLoginPage appRole={appRole} />} />
          <Route element={<RequireRole role={appRole} />}>
            <Route path="/ca" element={<h1>Trang Ca của tôi</h1>} />
          </Route>
        </Routes>
      </InternalSessionProvider>
    </MemoryRouter>,
  );
}

async function signIn() {
  const u = userEvent.setup();
  await u.type(await screen.findByLabelText(/^Tên đăng nhập hoặc email/), 'nv@x');
  await u.type(screen.getByLabelText(/^Mật khẩu/), 'Demo@12345');
  await u.click(screen.getByRole('button', { name: 'Đăng nhập' }));
}

describe('NB-00 Đăng nhập nội bộ', () => {
  it('a: một vai trò thì vào thẳng trang đầu của phân hệ, gửi audience internal', async () => {
    const calls = stub({ ...anonymous, 'POST /auth/login': () => ({ body: { accessToken: 't', user: user() } }) });
    renderLogin();
    expect(await screen.findByText('Dành cho nhân viên vận hành, quản lý, giám đốc và quản trị hệ thống.')).toBeInTheDocument();
    await signIn();
    expect(await screen.findByRole('heading', { name: 'Trang Ca của tôi' })).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/login')?.body).toMatchObject({ audience: 'internal' });
  });

  it('sai thông tin thì báo chung, không nói sai trường nào', async () => {
    stub({ ...anonymous, 'POST /auth/login': () => ({ status: 401, body: { status: 401, code: 'UNAUTHENTICATED' } }) });
    renderLogin();
    await signIn();
    expect(await screen.findByText(/Tên đăng nhập hoặc mật khẩu chưa đúng/)).toBeInTheDocument();
  });

  it('b: tài khoản bị khóa thì hiện thời điểm mở lại, khóa nút đăng nhập', async () => {
    stub({ ...anonymous, 'POST /auth/login': () => ({ status: 403, body: { status: 403, code: 'ACCOUNT_LOCKED', lockedUntil: '2099-01-01T08:00:00+07:00' } }) });
    renderLogin();
    await signIn();
    expect(await screen.findByText(/Tài khoản tạm khóa/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeDisabled();
  });

  it('c: kiêm nhiệm thì chọn phân hệ, đặt phân hệ cho phiên rồi vào', async () => {
    const calls = stub({
      ...anonymous,
      'POST /auth/login': () => ({ body: { accessToken: 't', user: user({ role: 'ROM', roles: ['ROM', 'NVVH'] }) } }),
      'POST /auth/switch-role': () => ({ body: { activeRole: 'NVVH' } }),
      'GET /me': () => ({ body: user() }),
    });
    renderLogin();
    await signIn();
    const u = userEvent.setup();
    expect(await screen.findByRole('button', { name: 'Phân hệ Quản trị' })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Phân hệ Tác nghiệp' }));
    expect(await screen.findByRole('heading', { name: 'Trang Ca của tôi' })).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/switch-role')?.body).toEqual({ role: 'NVVH' });
  });

  it('d: chưa có chi nhánh thì không vào, hướng dẫn liên hệ Quản trị hệ thống', async () => {
    stub({ ...anonymous, 'POST /auth/login': () => ({ body: { accessToken: 't', user: user({ branchIds: [] }) } }), 'POST /auth/logout': () => ({ status: 204 }) });
    renderLogin();
    await signIn();
    expect(await screen.findByText(/chưa được gán vai trò hoặc chi nhánh/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Trang Ca của tôi' })).not.toBeInTheDocument();
  });
});

describe('RequireRole', () => {
  it('chưa đăng nhập thì về NB-00', async () => {
    stub(anonymous);
    renderLogin('NVVH', '/ca');
    expect(await screen.findByLabelText(/^Tên đăng nhập hoặc email/)).toBeInTheDocument();
  });

  it('đã đăng nhập đúng vai trò thì vào trang', async () => {
    stub({ 'POST /auth/refresh': () => ({ body: { accessToken: 't' } }), 'GET /me': () => ({ body: user() }) });
    renderLogin('NVVH', '/ca');
    expect(await screen.findByRole('heading', { name: 'Trang Ca của tôi' })).toBeInTheDocument();
  });

  it('kiêm nhiệm đang ở phân hệ khác thì đặt lại phân hệ rồi vào', async () => {
    let me = user({ role: 'ROM', roles: ['ROM', 'NVVH'] });
    const calls = stub({
      'POST /auth/refresh': () => ({ body: { accessToken: 't' } }),
      'GET /me': () => ({ body: me }),
      'POST /auth/switch-role': () => { me = { ...me, role: 'NVVH' }; return { body: {} }; },
    });
    renderLogin('NVVH', '/ca');
    expect(await screen.findByRole('heading', { name: 'Trang Ca của tôi' })).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.path === '/auth/switch-role')).toHaveLength(1));
  });

  it('token của khách không dùng được cho phía nội bộ', async () => {
    stub({ 'POST /auth/refresh': () => ({ body: { accessToken: 't' } }), 'GET /me': () => ({ body: user({ aud: 'customer' }) }) });
    renderLogin('NVVH', '/ca');
    expect(await screen.findByLabelText(/^Tên đăng nhập hoặc email/)).toBeInTheDocument();
  });
});
