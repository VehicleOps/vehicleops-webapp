import { act, screen, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOrder, renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const model = { id: 'VIOS', name: 'Toyota Vios', type: 'O_TO', seats: 5, dailyRate: 800000, depositAmount: 5000000 };
const customer = { id: 'KH-7', fullName: 'Lê Thảo', phone: '0900000007', email: null };
const quote = { days: 2, dailyRate: 800000, rentalAmount: 1600000, depositAmount: 5000000, totalAmount: 6600000 };

function createHandler(extra?: Handler): Handler {
  return (r) => {
    if (r.path === '/customer-accounts' && r.method === 'GET') return { body: { items: r.url.searchParams.get('phone') === '0900000007' ? [customer] : [] } };
    if (r.path === '/availability') return { body: { items: [model] } };
    if (r.path === '/rental-orders/quote') return { body: quote };
    return extra?.(r);
  };
}

async function toStep2(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText(/Số điện thoại khách/), '0900000007');
  await user.click(screen.getByRole('button', { name: 'Tìm khách' }));
  await user.click(await screen.findByRole('button', { name: 'Chọn khách' }));
}
async function fillTimes(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Nhận xe'), '2099-12-10T08:00');
  await user.type(screen.getByLabelText('Trả xe'), '2099-12-12T08:00');
}

describe('TN-02 Tạo đơn hộ', () => {
  it('tra cứu theo số giấy tờ đầy đủ và không gửi kèm số điện thoại', async () => {
    const calls = stubApi(({ path }) => path === '/customer-accounts' ? { body: { items: [customer] } } : undefined);
    renderApp('/tao-don');
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText('Tìm theo'), 'document');
    await user.type(screen.getByLabelText('Số giấy tờ'), 'AB-123456');
    await user.click(screen.getByRole('button', { name: 'Tìm khách' }));
    expect(await screen.findByText('Lê Thảo')).toBeInTheDocument();
    const query = calls.find((r) => r.path === '/customer-accounts')?.url.searchParams;
    expect(query?.get('docNumber')).toBe('AB123456');
    expect(query?.has('phone')).toBe(false);
  });
  it('đi hết ba bước và gửi đơn với Idempotency-Key, rồi dẫn tới đơn và thu cọc', async () => {
    const calls = stubApi(createHandler((r) => {
      if (r.path === '/rental-orders' && r.method === 'POST') return { status: 202, body: { requestId: 'REQ-1', status: 'QUEUED' } };
      if (r.path === '/reservation-requests/REQ-1') return { body: { requestId: 'REQ-1', status: 'SUCCEEDED', rentalOrderId: 'DT-9', orderStatus: 'CONFIRMED' } };
      return undefined;
    }));
    renderApp('/tao-don');
    const user = userEvent.setup();
    await toStep2(user);
    expect(screen.getByText(/Lê Thảo · 0900000007/)).toBeInTheDocument();
    await fillTimes(user);
    const next = screen.getByRole('button', { name: 'Tiếp tục' });
    expect(next).toBeDisabled();
    await user.click(await screen.findByRole('button', { name: /Toyota Vios/ }));
    await user.click(next);
    expect(await screen.findByText('6.600.000 đ')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tạo đơn' }));
    expect(await screen.findByText(/Đã tạo đơn DT-9/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Thu cọc tại quầy' })).toHaveAttribute('href', '/don/DT-9/thu-tien');
    const post = calls.find((c) => c.path === '/rental-orders' && c.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(post?.body).toEqual({ customerId: 'KH-7', vehicleModelId: 'VIOS', pickupBranchId: 'CN-Q1', pickupAt: '2099-12-10T08:00:00+07:00', returnAt: '2099-12-12T08:00:00+07:00' });
  });

  it('khách chưa có: tạo hồ sơ rồi sang bước 2 với ghi chú khách mới', async () => {
    const calls = stubApi(createHandler((r) => (r.path === '/customer-accounts' && r.method === 'POST' ? { status: 201, body: { id: 'KH-9', fullName: 'Ngô Tuấn', phone: '0911111111', email: null } } : undefined)));
    renderApp('/tao-don');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Số điện thoại khách/), '0911111111');
    await user.click(screen.getByRole('button', { name: 'Tìm khách' }));
    await user.click(await screen.findByRole('button', { name: 'Tạo hồ sơ khách' }));
    await user.type(screen.getByLabelText(/Họ và tên/), 'Ngô Tuấn');
    await user.click(screen.getByRole('button', { name: 'Tạo hồ sơ' }));
    expect(await screen.findByText(/Khách mới, chưa đủ dữ liệu để đánh giá rủi ro/)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/customer-accounts' && c.method === 'POST')?.body).toEqual({ fullName: 'Ngô Tuấn', phone: '0911111111' });
  });

  it('số điện thoại sai định dạng không cho tìm', async () => {
    stubApi(createHandler());
    renderApp('/tao-don');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Số điện thoại khách/), '123');
    expect(screen.getByText(/10 số, bắt đầu bằng 0/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tìm khách' })).toBeDisabled();
  });

  it('xe vừa bị giữ hết: báo và cho chọn lại', async () => {
    stubApi(createHandler((r) => {
      if (r.path === '/rental-orders' && r.method === 'POST') return { status: 202, body: { requestId: 'REQ-2', status: 'QUEUED' } };
      if (r.path === '/reservation-requests/REQ-2') return { body: { requestId: 'REQ-2', status: 'REJECTED', reason: 'NO_VEHICLE_AVAILABLE' } };
      return undefined;
    }));
    renderApp('/tao-don');
    const user = userEvent.setup();
    await toStep2(user);
    await fillTimes(user);
    await user.click(await screen.findByRole('button', { name: /Toyota Vios/ }));
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await user.click(await screen.findByRole('button', { name: 'Tạo đơn' }));
    expect(await screen.findByText(/vừa được giữ hết/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chọn lại xe' }));
    expect(await screen.findByLabelText('Nhận xe')).toBeInTheDocument();
  });

  it('không có xe phù hợp thì báo trống', async () => {
    stubApi((r) => (r.path === '/availability' ? { body: { items: [] } } : createHandler()(r)));
    renderApp('/tao-don');
    const user = userEvent.setup();
    await toStep2(user);
    await fillTimes(user);
    expect(await screen.findByText('Không có xe phù hợp')).toBeInTheDocument();
  });
});

describe('TN-05 Gia hạn đơn hộ', () => {
  const inProgress = makeOrder({ status: 'IN_PROGRESS', allowedActions: ['return', 'extend'] });
  const base = (extra?: Handler): Handler => (r) => {
    if (r.path === '/rental-orders/DT-1') return { body: inProgress, headers: { ETag: '"v1"' } };
    if (r.path === '/rental-orders/quote') return { body: { extraDays: 1, dailyRate: 800000, extensionAmount: 800000 } };
    return extra?.(r);
  };

  it('đơn đang thuê có nút Gia hạn hộ', async () => {
    stubApi(base());
    renderApp('/don/DT-1');
    expect(await screen.findByRole('link', { name: 'Gia hạn hộ' })).toHaveAttribute('href', '/don/DT-1/gia-han');
  });

  it('chọn giờ trả mới, xem phí và gửi với Idempotency-Key; thành công thì báo giờ mới', async () => {
    const calls = stubApi(base((r) => {
      if (r.path === '/rental-orders/DT-1/extend') return { status: 202, body: { requestId: 'REQ-5', status: 'QUEUED' } };
      if (r.path === '/reservation-requests/REQ-5') return { body: { requestId: 'REQ-5', status: 'SUCCEEDED', newReturnAt: '2099-12-13T08:00:00+07:00' } };
      return undefined;
    }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderApp('/don/DT-1/gia-han', client);
    const user = userEvent.setup();
    const send = await screen.findByRole('button', { name: 'Gửi yêu cầu gia hạn' });
    expect(send).toBeDisabled();
    await user.type(screen.getByLabelText('Giờ trả mới'), '2099-12-13T08:00');
    expect(await screen.findByText('800.000 đ')).toBeInTheDocument();
    await user.click(send);
    expect(await screen.findByText(/Gia hạn thành công/)).toBeInTheDocument();
    await act(() => client.invalidateQueries());
    expect(calls.filter((c) => c.path.endsWith('/quote'))).toHaveLength(1);
    const post = calls.find((c) => c.path.endsWith('/extend'));
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(post?.body).toEqual({ returnAt: '2099-12-13T08:00:00+07:00' });
  });

  it('trùng đơn kế tiếp: báo giờ muộn nhất và cho chọn giờ khác', async () => {
    stubApi(base((r) => {
      if (r.path === '/rental-orders/DT-1/extend') return { status: 202, body: { requestId: 'REQ-6', status: 'QUEUED' } };
      if (r.path === '/reservation-requests/REQ-6') return { body: { requestId: 'REQ-6', status: 'REJECTED', reason: 'SCHEDULE_CONFLICT', maxReturnAt: '2099-12-12T20:00:00+07:00' } };
      return undefined;
    }));
    renderApp('/don/DT-1/gia-han');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Giờ trả mới'), '2099-12-13T08:00');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gửi yêu cầu gia hạn' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Gửi yêu cầu gia hạn' }));
    expect(await screen.findByText(/Giờ trả muộn nhất có thể gia hạn là/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chọn giờ khác' }));
    expect(await screen.findByLabelText('Giờ trả mới')).toHaveValue('');
  });

  it('đơn quá hạn không gia hạn được', async () => {
    stubApi((r) => (r.path === '/rental-orders/DT-1' ? { body: makeOrder({ status: 'OVERDUE', allowedActions: ['return'] }) } : undefined));
    renderApp('/don/DT-1/gia-han');
    expect(await screen.findByText(/không gia hạn được. Hãy nhận lại xe/)).toBeInTheDocument();
  });
});
