import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const order = {
  id: 'DT-1', status: 'SETTLED', version: 3, customerId: 'KH-1', channel: 'ONLINE', createdAt: '2026-12-06T08:00:00+07:00', vehicleModelId: 'VIOS', vehicleId: 'V-1',
  pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1', pickupAt: '2026-12-08T08:00:00+07:00', returnAt: '2026-12-10T08:00:00+07:00', lateFee: 0,
  priceSnapshot: { dailyRate: 800000, days: 2, rentalAmount: 1600000, depositAmount: 5000000 },
  vehicle: { plate: '51A-123.45', modelName: 'Toyota Vios' }, deposit: { id: 'D', status: 'REFUNDED', amount: 5000000, holdbackAmount: 0, debtAmount: 0, refundAmount: 5000000 },
  allowedActions: [],
};
const refund = (over: Record<string, unknown> = {}) => ({
  id: 'RF-4', rentalOrderId: 'DT-1', amount: 5000000, reason: 'DEPOSIT_SETTLEMENT', channel: 'VNPAY', status: 'FAILED', requestedAt: '2026-12-10T09:00:00+07:00',
  processedAt: '2026-12-10T09:01:00+07:00', completedAt: null, completedByName: null, manualMethod: null, reference: null, ...over,
});

describe('QT-15 Hoàn tiền bị cổng từ chối', () => {
  it('ROM nhập mã chứng từ chuyển khoản rồi ghi nhận đã hoàn', async () => {
    let done = false;
    const calls = stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: order };
      if (path === '/rental-orders/DT-1/timeline') return { body: { items: [] } };
      if (path === '/refunds') return { body: { items: [refund(done ? { status: 'SUCCEEDED', manualMethod: 'BANK_TRANSFER', reference: 'VCB-0012', completedByName: 'Phạm Long' } : {})], total: 1 } };
      if (path === '/refunds/RF-4/complete') { done = true; return { body: refund({ status: 'SUCCEEDED', manualMethod: 'BANK_TRANSFER', reference: 'VCB-0012' }) }; }
      return undefined;
    });
    renderApp('/don/DT-1');
    const user = userEvent.setup();
    expect(await screen.findByText('Hoàn không thành công')).toBeInTheDocument();
    expect(screen.getByText(/Cổng thanh toán từ chối 1 khoản hoàn/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ghi nhận đã chuyển khoản' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Ghi nhận đã hoàn' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Mã chứng từ chuyển khoản/), 'VCB-0012');
    await user.click(confirm);
    expect(await screen.findByText(/Đã ghi nhận hoàn 5.000.000 đ bằng chuyển khoản, mã chứng từ VCB-0012/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/refunds/RF-4/complete')?.body).toEqual({ method: 'BANK_TRANSFER', reference: 'VCB-0012' });
    expect(await screen.findByText('Đã hoàn')).toBeInTheDocument();
  });
});
