import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOrder, renderApp, stubApi } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const refund = (over: Record<string, unknown> = {}) => ({
  id: 'RF-1', rentalOrderId: 'DT-1', amount: 2000000, reason: 'DEPOSIT_SETTLEMENT', channel: 'CASH', status: 'PENDING', requestedAt: '2026-12-11T09:00:00+07:00',
  processedAt: null, completedAt: null, completedByName: null, manualMethod: null, reference: null, ...over,
});

describe('Chi tiền hoàn tại quầy', () => {
  it('liệt kê khoản chờ hoàn ở trang sau khi chưa có API việc hôm nay', async () => {
    stubApi(({ path, url }) => {
      if (path === '/rental-orders') return { body: { items: [url.searchParams.get('page') === '1'
        ? makeOrder({ id: 'DT-2', status: 'CANCELLED' })
        : makeOrder({ status: 'CANCELLED', pendingRentalRefund: 250000 })], meta: { total: 2 } } };
      if (path === '/vehicles' || path === '/incidents') return { body: { items: [] } };
      return undefined;
    });
    renderApp('/viec-hom-nay');
    const section = await screen.findByRole('region', { name: 'Chờ hoàn tiền tại quầy' });
    expect(within(section).getByRole('link')).toHaveAttribute('href', '/don/DT-1');
  });
  it.each(['cọc', 'thuê'])('F-46: thiếu tiền mặt giữ khoản hoàn %s để thử lại', async (kind) => {
    stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'CANCELLED', pendingCashRefund: 2000000, pendingRentalRefund: 125000 }) };
      if (path === '/refunds') return { body: { items: [refund()] } };
      if (path === '/payments/cash') return { status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code: 'INSUFFICIENT_CASH', target: 'cashFloat' }] } };
      return undefined;
    });
    const user = userEvent.setup();
    renderApp(kind === 'cọc' ? '/don/DT-1' : '/don/DT-1/thu-tien?muc=hoan-tien-thue');
    if (kind === 'cọc') {
      await user.click(await screen.findByRole('button', { name: 'Chi tiền hoàn' }));
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chi 2.000.000 đ' }));
    } else {
      await user.type(await screen.findByLabelText(/Số tiền chi/), '125000');
      await user.click(screen.getByRole('button', { name: 'Xác nhận chi hoàn tiền thuê' }));
    }
    expect(await screen.findByText('Két không đủ tiền mặt để chi khoản này')).toBeInTheDocument();
    expect(screen.getByText(kind === 'cọc' ? 'Đang hoàn' : 'Tiền thuê chờ hoàn')).toBeInTheDocument();
    expect(screen.queryByText(/Đã ghi nhận/)).not.toBeInTheDocument();
  });

  it('R13: quầy thấy số dư dự phòng đã giải tỏa và không có lệnh chi thêm', async () => {
    stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'SETTLED' }) };
      if (path.endsWith('/deposit')) return { body: { ...makeOrder().deposit, status: 'REFUNDED', pendingCashRefund: 0, holdbackAmount: 1500000, refundAmount: 5000000, deductions: [] } };
      if (path === '/refunds') return { body: { items: [refund({ status: 'SUCCEEDED' })] } };
      return undefined;
    });
    renderApp('/don/DT-1/quyet-toan');
    expect((await screen.findByText('Còn giữ dự phòng')).nextElementSibling).toHaveTextContent('0 đ');
    expect(screen.getByText('Chờ chi tại quầy').nextElementSibling).toHaveTextContent('0 đ');
    expect(screen.queryByText(/1\.500\.000 đ/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chi tiền hoàn' })).not.toBeInTheDocument();
  });

  it('chi cọc theo số tiền chờ hoàn từ máy chủ', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'CANCELLED', pendingCashRefund: 2000000 }) };
      if (path === '/refunds') return { body: { items: [refund()] } };
      if (path === '/payments/cash') return { status: 422, body: { status: 422, errors: [{ code: 'NO_OPEN_SHIFT', target: 'shift' }] } };
      return undefined;
    });
    renderApp('/don/DT-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Chi tiền hoàn' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chi 2.000.000 đ' }));
    expect(await screen.findByText(/chưa có ca đang mở/)).toBeInTheDocument();
    const call = calls.find((c) => c.path === '/payments/cash');
    expect(call?.body).toEqual({ purpose: 'DEPOSIT_REFUND', amount: 2000000, method: 'CASH', rentalOrderId: 'DT-1' });
    expect(call?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(calls.some((c) => c.path.endsWith('/complete'))).toBe(false);
  });

  it('khoản hoàn tiền mặt đang chờ: xác nhận thì gửi lệnh có Idempotency-Key và báo đã ghi vào Cash Float', async () => {
    let done = false;
    const calls = stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'OPERATIONALLY_CLOSED', allowedActions: [] }), headers: { ETag: '"v1"' } };
      if (path === '/refunds') return { body: { items: [refund(done ? { status: 'SUCCEEDED', completedAt: '2026-12-11T10:00:00+07:00', completedByName: 'Nguyễn Văn' } : {})], total: 1 } };
      if (path === '/refunds/RF-1/complete') { done = true; return { body: refund({ status: 'SUCCEEDED' }) }; }
      return undefined;
    });
    renderApp('/don/DT-1');
    const user = userEvent.setup();
    expect(await screen.findByText('Hoàn cọc sau quyết toán: 2.000.000 đ')).toBeInTheDocument();
    expect(screen.getByText('Đang hoàn')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chi tiền hoàn' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Chi 2.000.000 đ' }));
    expect(await screen.findByText(/Đã ghi nhận chi hoàn 2.000.000 đ/)).toBeInTheDocument();
    const call = calls.find((c) => c.path === '/refunds/RF-1/complete');
    expect(call?.body).toEqual({ method: 'CASH' });
    expect(call?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(calls.find((c) => c.path === '/refunds')?.url.searchParams.get('rentalOrderId')).toBe('DT-1');
    expect(await screen.findByText('Đã hoàn')).toBeInTheDocument();
  });

  it('khoản hoàn qua cổng thanh toán không có nút chi tại quầy', async () => {
    stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'OPERATIONALLY_CLOSED', allowedActions: [] }), headers: { ETag: '"v1"' } };
      if (path === '/refunds') return { body: { items: [refund({ channel: 'VNPAY' })], total: 1 } };
      return undefined;
    });
    renderApp('/don/DT-1');
    expect(await screen.findByText('Qua cổng thanh toán')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chi tiền hoàn' })).not.toBeInTheDocument();
  });
});
