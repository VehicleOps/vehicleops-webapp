import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from './test-utils';

afterEach(() => vi.unstubAllGlobals());

describe('App', () => {
  it('đường dẫn lạ hiện trang 404 có nút quay về', async () => {
    stubApi(({ url }) => (url.pathname.endsWith('/auth/refresh') ? { status: 401, body: {} } : undefined));
    renderApp('/khong-ton-tai');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/');
  });

  it('/403 hiện trang không có quyền', async () => {
    stubApi(({ url }) => (url.pathname.endsWith('/auth/refresh') ? { status: 401, body: {} } : undefined));
    renderApp('/403');
    expect(await screen.findByRole('heading', { name: 'Bạn không có quyền xem trang này' })).toBeInTheDocument();
  });
});
