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
