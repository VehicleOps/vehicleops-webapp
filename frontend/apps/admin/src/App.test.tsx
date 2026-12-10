import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { InternalSessionProvider } from '@vehicleops/internal-auth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

afterEach(() => vi.unstubAllGlobals());

const ME = { id: 'U-1', role: 'ROM', roles: ['ROM'], aud: 'internal', displayName: 'Người dùng', email: null, branchIds: ['CN-Q1'], status: 'ACTIVE', version: 1 };

function renderAt(path: string, signedIn: boolean) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const p = String(input);
    if (p.endsWith('/auth/refresh')) return signedIn ? Response.json({ accessToken: 't' }) : new Response('{}', { status: 401 });
    if (p.endsWith('/me')) return Response.json(ME);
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

describe('App', () => {
  it('chưa đăng nhập thì về NB-00', async () => {
    renderAt('/hop-thu', false);
    expect(await screen.findByText('Dành cho nhân viên vận hành, quản lý, giám đốc và quản trị hệ thống.')).toBeInTheDocument();
  });

  it('đường dẫn lạ hiện trang 404 có nút quay về', async () => {
    renderAt('/khong-ton-tai', true);
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang chính' })).toHaveAttribute('href', '/hop-thu');
  });

  it('/403 hiện trang không có quyền', async () => {
    renderAt('/403', true);
    expect(await screen.findByRole('heading', { name: 'Bạn không có quyền xem trang này' })).toBeInTheDocument();
  });
});
