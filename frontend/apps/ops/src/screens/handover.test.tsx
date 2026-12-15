import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOrder, renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const etagHeader = { ETag: '"v1"' };
const cond = (over: Record<string, boolean> = {}) => ({
  orderId: 'DT-1', ready: false,
  conditions: [{ code: 'RENTER_DOCUMENTS_VALID', ok: false }, { code: 'CONTRACT_ACCEPTED', ok: true, ...(over.CONTRACT_ACCEPTED === false && { ok: false }) }, { code: 'DEPOSIT_HELD', ok: over.DEPOSIT_HELD ?? true }, { code: 'INSPECTION_RECORDED', ok: false }],
});

function orderRoutes(order = makeOrder(), readiness = cond()): Handler {
  return ({ path }) => {
    if (path === '/rental-orders/DT-1') return { body: order, headers: etagHeader };
    if (path === '/rental-orders/DT-1/handover-readiness') return { body: readiness };
    return undefined;
  };
}

it('TN-19: xe chưa được giữ thì chờ kiểm tra lại, không tạo biên bản sớm', async () => {
  let status = 'AVAILABLE';
  const readiness = cond();
  readiness.conditions[0]!.ok = true;
  const calls = stubApi((r) => r.path === '/vehicles/V-1' ? { body: { id: 'V-1', status } } : orderRoutes(makeOrder(), readiness)(r));
  renderApp('/don/DT-1/giao-xe/kiem-tra');
  await screen.findByText(/Xe chưa được giữ/);
  const next = screen.getByRole('button', { name: 'Tiếp: biên bản bàn giao' });
  expect(next).toBeDisabled();
  status = 'RESERVED';
  await userEvent.setup().click(screen.getByRole('button', { name: 'Kiểm tra lại' }));
  await waitFor(() => expect(next).toBeEnabled());
  expect(calls.some((r) => r.path.startsWith('/inspections/'))).toBe(false);
});

describe('Thanh toán theo khoản trên đơn', () => {
  it.each([
    ['tien-thue', 'RENTAL'],
    ['hoan-tien-thue', 'RENTAL_REFUND'],
    ['phi&phi=PH-1', 'CHARGE'],
  ])('gửi đúng mục đích %s và dùng lại khóa khi thử lại', async (muc, purpose) => {
    let attempts = 0;
    const calls = stubApi((r) => {
      if (r.path === '/rental-orders/DT-1') return { body: makeOrder({ rentalFeeDue: 125000, pendingRentalRefund: 125000 }) };
      if (r.path.endsWith('/deposit')) return { body: { deductions: [{ id: 'PH-1', status: 'PENDING', amount: 125000, kind: 'LATE_FEE' }] } };
      if (r.path === '/payments/cash') return ++attempts === 1 ? { status: 503, body: {} } : { status: 201, body: { paymentId: 'TM-1' } };
      return undefined;
    });
    renderApp('/don/DT-1/thu-tien?muc=' + muc);
    const user = userEvent.setup();
    const input = await screen.findByLabelText(/Số tiền (nhận|chi)/);
    const button = screen.getByRole('button', { name: /Ghi nhận khoản thu|Xác nhận chi hoàn tiền thuê/ });
    await user.type(input, '12500');
    expect(button).toBeDisabled();
    await user.type(input, '0');
    await user.click(button);
    await user.click(await screen.findByRole('button', { name: 'Thử lại' }));
    await screen.findByText(/Đã ghi nhận/);
    const payments = calls.filter((r) => r.path === '/payments/cash');
    expect(payments).toHaveLength(2);
    expect(payments[0]?.body).toEqual({ rentalOrderId: 'DT-1', method: 'CASH', amount: 125000, purpose, ...(purpose === 'CHARGE' && { orderChargeId: 'PH-1' }) });
    expect(payments[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(payments[1]?.headers.get('Idempotency-Key')).toBe(payments[0]?.headers.get('Idempotency-Key'));
  });

  it('chỉ đưa sang thu tiền thuê sau khi giấy tờ đạt', async () => {
    const readiness = cond();
    readiness.conditions[0]!.ok = true;
    readiness.conditions.push({ code: 'RENTAL_FEE_PAID', ok: false });
    stubApi(orderRoutes(makeOrder({ rentalFeeDue: 125000 }), readiness));
    renderApp('/don/DT-1/giao-xe/kiem-tra');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Thu tiền thuê tại quầy' }));
    expect(await screen.findByText('Tiền thuê phải thu')).toBeInTheDocument();
  });
});

describe('TN-04 Chi tiết đơn', () => {
  it('cọc đã đóng nhưng còn chờ chi tại quầy', async () => {
    const deposit = { ...makeOrder().deposit, status: 'REFUNDED' };
    stubApi(orderRoutes(makeOrder({ status: 'CANCELLED', allowedActions: [], deposit, pendingCashRefund: 5000000 })));
    renderApp('/don/DT-1');
    expect(await screen.findByText('Chờ hoàn cọc tại quầy')).toBeInTheDocument();
    expect(screen.queryByText('Đã hoàn cọc')).not.toBeInTheDocument();
  });

  it('a: đơn đã xác nhận có Bắt đầu giao xe và Hủy đơn, không hiện mã nghiệp vụ', async () => {
    stubApi(orderRoutes());
    renderApp('/don/DT-1');
    expect(await screen.findByRole('link', { name: 'Bắt đầu giao xe' })).toHaveAttribute('href', '/don/DT-1/giao-xe/kiem-tra');
    expect(screen.getByRole('button', { name: 'Hủy đơn' })).toBeInTheDocument();
    expect(screen.getByText('51A-123.45 · Toyota Vios')).toBeInTheDocument();
    expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
    expect(screen.queryByText('CONFIRMED')).not.toBeInTheDocument();
  });

  it('b: đơn quá hạn có banner trễ, không có nút giao xe', async () => {
    stubApi(orderRoutes(makeOrder({ status: 'OVERDUE', returnAt: '2000-01-01T08:00:00+07:00', allowedActions: ['return'] })));
    renderApp('/don/DT-1');
    expect(await screen.findByText(/Quá hạn trả xe, trễ khoảng/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bắt đầu giao xe' })).not.toBeInTheDocument();
  });

  it('hủy đơn gửi If-Match và quay về việc hôm nay; 412 hiện mẫu dữ liệu vừa thay đổi', async () => {
    let fail = true;
    const calls = stubApi((r) => {
      if (r.path === '/rental-orders/DT-1/cancel') return fail ? { status: 412, body: { status: 412, code: 'VERSION_CONFLICT' } } : { body: makeOrder({ status: 'CANCELLED' }) };
      if (r.path === '/work-queue') return { body: { pickups: [], returns: [], overdue: [], readinessChecks: [], incidentsToVerify: [], maintenanceOrders: [], incidentActions: [] } };
      return orderRoutes()(r);
    });
    renderApp('/don/DT-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hủy đơn' }));
    expect(await screen.findByText('Bản ghi vừa được cập nhật bởi người khác, vui lòng tải lại.')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/cancel'))?.headers.get('If-Match')).toBe('"v1"');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Hủy đơn' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hủy đơn' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Việc hôm nay' })).toBeInTheDocument();
  });
});

describe('TN-19 Kiểm tra trước giao xe', () => {
  it('chưa giữ cọc thì hiện "Chưa giữ cọc", chặn sang giấy tờ, có lối thu cọc', async () => {
    stubApi(orderRoutes(makeOrder(), cond({ DEPOSIT_HELD: false })));
    renderApp('/don/DT-1/giao-xe/kiem-tra');
    expect(await screen.findByText('Chưa giữ cọc')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp: kiểm tra giấy tờ' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Thu cọc tại quầy' })).toHaveAttribute('href', '/don/DT-1/thu-tien');
  });

  it('đủ điều kiện thì cho tiếp tục', async () => {
    stubApi(orderRoutes());
    renderApp('/don/DT-1/giao-xe/kiem-tra');
    expect(await screen.findByText('Đã giữ cọc')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp: kiểm tra giấy tờ' })).toBeEnabled();
  });

  it('c: hợp đồng chưa chấp nhận, khách đánh dấu đồng ý mới ghi nhận được', async () => {
    const calls = stubApi((r) => (r.path.endsWith('/contract/accept') ? { body: makeOrder() } : orderRoutes(makeOrder({ contractAccepted: false }), cond({ CONTRACT_ACCEPTED: false }))(r)));
    renderApp('/don/DT-1/giao-xe/kiem-tra');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Khách xác nhận hợp đồng tại quầy' }));
    const save = screen.getByRole('button', { name: 'Ghi nhận khách đồng ý' });
    expect(save).toBeDisabled();
    await user.click(screen.getByLabelText('Tôi đã đọc và đồng ý với hợp đồng thuê xe'));
    await user.click(save);
    await waitFor(() => expect(calls.some((c) => c.path === '/rental-orders/DT-1/contract/accept')).toBe(true));
  });
});

describe('TN-07 Thu tiền tại quầy', () => {
  const pending = makeOrder({ deposit: { id: 'DEP-1', status: 'PENDING', amount: 5000000, holdbackAmount: 0, debtAmount: 0, refundAmount: 0 } });

  it('số nhận khác số cọc thì chặn nút; đúng thì ghi nhận kèm Idempotency-Key', async () => {
    const calls = stubApi((r) => (r.path === '/payments/cash' ? { status: 201, body: { paymentId: 'TM-1', depositStatus: 'HELD' } } : orderRoutes(pending)(r)));
    renderApp('/don/DT-1/thu-tien');
    const user = userEvent.setup();
    const input = await screen.findByLabelText('Số tiền nhận');
    const submit = screen.getByRole('button', { name: 'Ghi nhận khoản thu' });
    await user.type(input, '4000000');
    expect(submit).toBeDisabled();
    expect(screen.getByText('Số tiền nhận phải bằng số tiền cọc phải thu.')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, '5000000');
    await user.click(submit);
    expect(await screen.findByText(/Đã ghi nhận khoản thu/)).toBeInTheDocument();
    const call = calls.find((c) => c.path === '/payments/cash');
    expect(call?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(call?.body).toMatchObject({ rentalOrderId: 'DT-1', purpose: 'DEPOSIT', amount: 5000000 });
  });

  it('thu công nợ cho nhận một phần', async () => {
    const debtOrder = makeOrder({ status: 'OPERATIONALLY_CLOSED', deposit: { id: 'DEP-1', status: 'DEBT', amount: 5000000, holdbackAmount: 0, debtAmount: 300000, refundAmount: 0 } });
    stubApi((r) => (r.path === '/payments/cash' ? { status: 201, body: { paymentId: 'TM-2' } } : orderRoutes(debtOrder)(r)));
    renderApp('/don/DT-1/thu-tien?muc=cong-no');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Số tiền nhận'), '100000');
    expect(screen.getByRole('button', { name: 'Ghi nhận khoản thu' })).toBeEnabled();
    await user.clear(screen.getByLabelText('Số tiền nhận'));
    await user.type(screen.getByLabelText('Số tiền nhận'), '400000');
    expect(screen.getByRole('button', { name: 'Ghi nhận khoản thu' })).toBeDisabled();
  });
});
