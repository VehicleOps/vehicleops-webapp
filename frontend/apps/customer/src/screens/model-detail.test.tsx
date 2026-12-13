import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRANCHES, VIOS, renderApp, stubApi } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const QUERY = 'branch=CN-Q1&from=2099-12-10T08:00&to=2099-12-12T08:00';
const POLICY = [{ key: 'H', value: 24, unit: 'HOURS' }, { key: 'G', value: 30, unit: 'MINUTES' }, { key: 'FORFEIT_RATE', value: 20, unit: 'PERCENT' }];

function api(available: boolean) {
  return ({ url }: { url: URL }) => {
    if (url.pathname.endsWith('/branches')) return { body: BRANCHES };
    if (url.pathname.endsWith('/policy-parameters')) return { body: POLICY };
    if (url.pathname.endsWith('/vehicle-models/VIOS')) return { body: VIOS };
    if (url.pathname.endsWith('/availability')) return { body: { items: available ? [VIOS] : [], suggestions: [], alternativeBranchIds: [] } };
    return undefined;
  };
}

describe('KH-05 Chi tiết mẫu xe', () => {
  it('không cho đặt khi giá chưa có hiệu lực', async () => {
    stubApi((req) => req.url.pathname.endsWith('/vehicle-models/VIOS')
      ? { body: { ...VIOS, dailyRate: null, depositAmount: null } }
      : api(true)(req));
    renderApp(`/mau-xe/VIOS?${QUERY}`);
    expect(await screen.findByText(/chưa có giá thuê/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đặt xe' })).not.toBeInTheDocument();
  });

  it('hiện thông tin mẫu xe, không có biển số, chính sách đọc từ tham số, đặt xe mang theo thời gian', async () => {
    stubApi(api(true));
    renderApp(`/mau-xe/VIOS?${QUERY}`);
    expect(await screen.findByRole('heading', { name: 'Toyota Vios' })).toBeInTheDocument();
    expect(screen.getByText('5 chỗ')).toBeInTheDocument();
    expect(screen.getByText(/800\.000/)).toBeInTheDocument();
    expect(screen.getByText(/5\.000\.000/)).toBeInTheDocument();
    expect(screen.queryByText(/\d{2}[A-Z]-\d{3}/)).not.toBeInTheDocument();
    const policy = await screen.findByRole('region', { name: 'Chính sách' });
    expect(await within(policy).findByText(/Hủy trước giờ nhận xe 24/)).toBeInTheDocument();
    expect(within(policy).getByText(/mất 20% tiền cọc giữ chỗ/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Đặt xe' })).toBeEnabled();
    expect(screen.getByRole('link', { name: '← Kết quả tìm xe' })).toHaveAttribute('href', expect.stringContaining('/tim-xe?'));
  });

  it('mẫu xe hết trong khung thời gian thì tắt nút Đặt xe và báo cho khách', async () => {
    stubApi(api(false));
    renderApp(`/mau-xe/VIOS?${QUERY}`);
    expect(await screen.findByText(/đã hết xe trong khung thời gian đã chọn/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đặt xe' })).toBeDisabled();
  });

  it('chưa chọn thời gian thì nhắc chọn và chưa cho đặt', async () => {
    stubApi(api(true));
    renderApp('/mau-xe/VIOS');
    expect(await screen.findByText('Chọn thời gian nhận và trả xe để đặt.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đặt xe' })).toBeDisabled();
  });

  it('mẫu xe không tồn tại (404) thì hiện trang không tìm thấy', async () => {
    stubApi(({ url }) => (url.pathname.endsWith('/branches') ? { body: BRANCHES } : url.pathname.endsWith('/vehicle-models/XYZ') ? { status: 404, body: { status: 404, code: 'NOT_FOUND' } } : undefined));
    renderApp('/mau-xe/XYZ');
    expect(await screen.findByText(/Không tìm thấy/i)).toBeInTheDocument();
  });
});
