import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOrder, renderApp, stubApi, withSession } from './test-utils';

afterEach(() => vi.unstubAllGlobals());

const consent = (over: Record<string, unknown> = {}) => ({
  purpose: 'DATA_PROCESSING', title: 'Xử lý dữ liệu cá nhân', required: true, accepted: true, needsReaccept: true,
  acceptedAt: '2026-10-01T08:00:00+07:00', termsVersion: '2.0', currentTermsVersion: '2.1', ...over,
});

/** Phiên đã đăng nhập, còn mục cần đồng ý. `delayMs` làm chậm riêng câu trả lời về sự đồng ý. */
function session(items = [consent()], delayMs = 0) {
  stubApi((req) => {
    const path = req.url.pathname.replace('/api/v1', '');
    if (path === '/me/consents') return { body: { items, meta: { requiresAction: true } } };
    if (path === '/rental-orders') return { body: { items: [makeOrder()], meta: { total: 1, page: 1, pageSize: 20 } } };
    return withSession(() => undefined)(req);
  });
  if (!delayMs) return;
  const answer = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('/me/consents')) await new Promise((r) => setTimeout(r, delayMs));
    return answer(input, init);
  });
}

const wide = () => vi.stubGlobal('matchMedia', () => ({ matches: true }));
const banner = () => screen.queryByRole('link', { name: 'Xem và đồng ý' });

describe('Banner đồng ý dữ liệu', () => {
  it('trang khác hiện banner kèm liên kết tới trang Sự đồng ý', async () => {
    session();
    renderApp('/tai-khoan');
    expect(await screen.findByRole('link', { name: 'Xem và đồng ý' })).toHaveAttribute('href', '/tai-khoan/dong-y');
  });

  it('trang Sự đồng ý ẩn banner và có thông báo cùng nút Đồng ý phiên bản mới', async () => {
    session();
    renderApp('/tai-khoan/dong-y');
    expect(await screen.findByRole('button', { name: 'Đồng ý phiên bản mới' })).toBeInTheDocument();
    expect(screen.getByText(/Điều khoản và chính sách dữ liệu có phiên bản mới/)).toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
  });

  it('văn bản theo phiên bản từng mục: trang Sự đồng ý có thông báo và nút Đồng ý ở từng mục', async () => {
    session([consent({ currentVersionNo: 6, versionNo: 4 })]);
    renderApp('/tai-khoan/dong-y');
    expect(await screen.findByText(/Hãy xem lại từng mục/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đồng ý' })).toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
  });

  it('màn rộng: giữ khung xương tới khi có câu trả lời, rồi banner và nội dung hiện cùng lúc', async () => {
    wide();
    session([consent()], 300);
    renderApp('/don');
    await screen.findByRole('status', { name: 'Đang tải' });
    expect(screen.queryByRole('heading', { name: 'Đơn của tôi' })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Đơn của tôi' })).toBeInTheDocument();
    expect(banner()).toBeInTheDocument();
  });

  it('màn rộng: quá 1 giây thì hiện nội dung, banner về sau vẫn hiện', async () => {
    wide();
    session([consent()], 1600);
    renderApp('/don');
    expect(await screen.findByRole('heading', { name: 'Đơn của tôi' }, { timeout: 1400 })).toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
    await waitFor(() => expect(banner()).toBeInTheDocument(), { timeout: 2000 });
  });

  it('lỗi khi lấy sự đồng ý không ảnh hưởng phiên: vẫn vào được trang', async () => {
    wide();
    stubApi((req) => {
      const path = req.url.pathname.replace('/api/v1', '');
      if (path === '/me/consents') return { status: 500, body: { status: 500, code: 'INTERNAL_ERROR' } };
      if (path === '/rental-orders') return { body: { items: [makeOrder()], meta: { total: 1, page: 1, pageSize: 20 } } };
      return withSession(() => undefined)(req);
    });
    renderApp('/don');
    expect(await screen.findByRole('heading', { name: 'Đơn của tôi' })).toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
  });
});
