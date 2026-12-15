import { act, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRANCHES, VIOS, makeOrder, renderApp, stubApi, withSession } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const orderRoutes = (order: Record<string, unknown>, extra?: Parameters<typeof withSession>[0]) =>
  withSession((req) => {
    const p = req.url.pathname.replace('/api/v1', '');
    if (p === '/branches') return { body: BRANCHES };
    if (p === '/vehicle-models') return { body: { items: [VIOS] } };
    if (p === '/rental-orders/DT-002') return { body: order, headers: { ETag: '"v1"' } };
    return extra?.(req);
  });

describe('KH-14 Thông báo', () => {
  const items = [
    { id: 'TB-1', title: 'Đơn DT-002 đã được xác nhận', link: '/don/DT-002/hop-dong', createdAt: '2026-12-06T09:00:00+07:00', read: false },
    { id: 'TB-2', title: 'Đã hoàn cọc', link: null, createdAt: '2026-12-05T09:00:00+07:00', read: true },
  ];

  it('hiện thời gian đầy đủ, lọc chưa đọc, đánh dấu đã đọc', async () => {
    let read = false;
    const calls = stubApi(withSession(({ url, method }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/notifications') return { body: { items: items.map((n) => (n.id === 'TB-1' ? { ...n, read } : n)), meta: { total: 2, unreadCount: read ? 0 : 1 } } };
      if (p === '/notifications/TB-1/read' && method === 'POST') { read = true; return { status: 204 }; }
      return undefined;
    }));
    renderApp('/thong-bao');
    expect(await screen.findByText('Đơn DT-002 đã được xác nhận')).toBeInTheDocument();
    expect(screen.getByText(/09:00 06\/12\/2026/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Chưa đọc \(1\)/ }));
    expect(screen.queryByText('Đã hoàn cọc')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã đọc' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/notifications/TB-1/read')).toBe(true));
    expect(await screen.findByText('Không có thông báo chưa đọc')).toBeInTheDocument();
  });

  it('thanh điều hướng hiện số chưa đọc', async () => {
    stubApi(withSession(({ url }) => (url.pathname.endsWith('/notifications') ? { body: { items, meta: { total: 2, unreadCount: 1 } } } : undefined)));
    renderApp('/tai-khoan');
    expect(await screen.findByLabelText('1 chưa đọc')).toBeInTheDocument();
  });
});

describe('KH-12 Gia hạn', () => {
  const inProgress = makeOrder({ status: 'IN_PROGRESS', allowedActions: ['extend', 'report-incident'], returnAt: '2099-12-12T08:00:00+07:00', deposit: null });

  it('đơn quá hạn không gia hạn trực tuyến', async () => {
    stubApi(orderRoutes(makeOrder({ status: 'OVERDUE', allowedActions: ['report-incident'] })));
    renderApp('/don/DT-002/gia-han');
    expect(await screen.findByText(/quá hạn nên không gia hạn trực tuyến/)).toBeInTheDocument();
  });

  it('báo giá phần gia hạn, gửi kèm Idempotency-Key, báo thành công', async () => {
    const calls = stubApi(orderRoutes(inProgress, ({ url, method }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/rental-orders/quote') return { body: { rentalOrderId: 'DT-002', extension: true, extraDays: 2, dailyRate: 800000, extensionAmount: 1600000, newRentalAmount: 3200000 } };
      if (p === '/rental-orders/DT-002/extend' && method === 'POST') return { status: 202, body: { requestId: 'REQ-5', status: 'QUEUED' } };
      if (p === '/reservation-requests/REQ-5') return { body: { requestId: 'REQ-5', status: 'SUCCEEDED', rentalOrderId: 'DT-002', newReturnAt: '2099-12-14T01:00:00.000Z' } };
      return undefined;
    }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderApp('/don/DT-002/gia-han', client);
    const input = await screen.findByLabelText(/^Giờ trả mới/);
    await userEvent.type(input, '2099-12-12T08:00');
    expect(calls.some((c) => c.path.endsWith('/quote'))).toBe(false);
    await userEvent.clear(input);
    await userEvent.type(input, '2099-12-14T08:00');
    expect(await screen.findByText('1.600.000 đ')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu gia hạn' }));
    expect(await screen.findByText('Gia hạn thành công')).toBeInTheDocument();
    await act(() => client.invalidateQueries());
    expect(calls.filter((c) => c.path.endsWith('/quote'))).toHaveLength(1);
    expect(calls.find((c) => c.path.endsWith('/extend'))?.headers.get('Idempotency-Key')).toBeTruthy();
  });

  it('trùng đơn kế tiếp hiện giờ trả muộn nhất', async () => {
    stubApi(orderRoutes(inProgress, ({ url, method }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/rental-orders/quote') return { body: { rentalOrderId: 'DT-002', extension: true, extraDays: 2, dailyRate: 800000, extensionAmount: 1600000, newRentalAmount: 3200000 } };
      if (p === '/rental-orders/DT-002/extend' && method === 'POST') return { status: 202, body: { requestId: 'REQ-6', status: 'QUEUED' } };
      if (p === '/reservation-requests/REQ-6') return { body: { requestId: 'REQ-6', status: 'REJECTED', reason: 'SCHEDULE_CONFLICT', maxReturnAt: '2099-12-13T08:00:00.000Z' } };
      return undefined;
    }));
    renderApp('/don/DT-002/gia-han');
    await userEvent.type(await screen.findByLabelText(/^Giờ trả mới/), '2099-12-14T08:00');
    await screen.findByText('1.600.000 đ');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu gia hạn' }));
    expect(await screen.findByText(/Giờ trả muộn nhất có thể gia hạn là 15:00 13\/12\/2099/)).toBeInTheDocument();
  });
});

describe('KH-15 Đánh giá', () => {
  it('bắt buộc chọn số sao trải nghiệm chung rồi gửi', async () => {
    const calls = stubApi(orderRoutes(makeOrder({ status: 'SETTLED', allowedActions: ['review'] }), ({ url, method }) =>
      url.pathname.endsWith('/reviews') && method === 'POST' ? { status: 201, body: { id: 'DG-1' } } : undefined));
    renderApp('/don/DT-002/danh-gia');
    await userEvent.click(await screen.findByRole('button', { name: 'Gửi đánh giá' }));
    expect(await screen.findByText('Hãy chọn số sao cho trải nghiệm chung.')).toBeInTheDocument();
    const overall = screen.getByRole('group', { name: 'Trải nghiệm chung' });
    await userEvent.click(within(overall).getByRole('button', { name: '4 sao' }));
    await userEvent.click(screen.getByRole('button', { name: 'Gửi đánh giá' }));
    expect(await screen.findByText('Đã gửi đánh giá')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/reviews'))?.body).toMatchObject({ rating: 4 });
  });

  it('đơn đã đánh giá chỉ đọc', async () => {
    stubApi(orderRoutes(makeOrder({ status: 'SETTLED', reviewed: true, allowedActions: [] })));
    renderApp('/don/DT-002/danh-gia');
    expect(await screen.findByText('Bạn đã đánh giá đơn này')).toBeInTheDocument();
  });
});

describe('KH-16 Gửi sự cố', () => {
  const active = makeOrder({ status: 'IN_PROGRESS', allowedActions: [], deposit: null, vehicle: { plate: '51B-304.14' } });

  it('kiểm tra loại và mô tả, giữ nội dung khi mất kết nối rồi thử lại với cùng khoá', async () => {
    let attempt = 0;
    const calls = stubApi(orderRoutes(active, ({ url, method }) => {
      if (url.pathname.endsWith('/incidents') && method === 'POST') {
        return attempt++ === 0 ? { status: 503, body: {} } : { status: 201, body: { id: 'SC-30' } };
      }
      return undefined;
    }));
    renderApp('/don/DT-002/su-co/moi');
    await userEvent.click(await screen.findByRole('button', { name: 'Gửi sự cố' }));
    expect(await screen.findByText('Hãy chọn loại sự cố.')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(/^Loại sự cố/), 'DAMAGE');
    await userEvent.type(screen.getByLabelText(/^Mô tả/), 'Xước cản sau khi đỗ xe');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi sự cố' }));
    expect(await screen.findByText(/Mất kết nối/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mô tả/)).toHaveValue('Xước cản sau khi đỗ xe');
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Đã tiếp nhận sự cố')).toBeInTheDocument();
    expect(screen.getByText(/SC-30/)).toBeInTheDocument();
    const posts = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/incidents'));
    expect(posts).toHaveLength(2);
    expect(posts[0]?.headers.get('Idempotency-Key')).toBe(posts[1]?.headers.get('Idempotency-Key'));
  });
});

describe('KH-13 Kết quả sự cố, khiếu nại', () => {
  const base = { id: 'SC-1', rentalOrderId: 'DT-002', type: 'DAMAGE', description: 'Xước cản', photoFileIds: [], version: 3, createdAt: '2026-12-06T09:00:00+07:00', dispute: null };
  const processed = { ...base, status: 'PROCESSED', result: { action: 'x', deductionAmount: 1500000, message: 'Khấu trừ chi phí sửa chữa.' }, disputeDeadlineAt: '2099-12-13T09:00:00+07:00', canDispute: true, canAccept: true };

  function incidentRoutes(incident: Record<string, unknown>) {
    return withSession(({ url, method }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/incidents/SC-1' && method === 'GET') return { body: incident, headers: { ETag: '"v3"' } };
      if (p === '/incidents/SC-1/disputes' && method === 'POST') return { status: 201, body: { ...incident, status: 'DISPUTED' } };
      return undefined;
    });
  }

  it('hiện kết quả, hạn khiếu nại và không lộ thông tin nội bộ', async () => {
    stubApi(incidentRoutes(processed));
    renderApp('/su-co/SC-1');
    expect(await screen.findByText('Khấu trừ chi phí sửa chữa.')).toBeInTheDocument();
    expect(screen.getByText('1.500.000 đ')).toBeInTheDocument();
    expect(screen.getByText('Đã có kết quả')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/ROM|AI|PROPOSAL/);
  });

  it('khiếu nại bắt buộc lý do và gửi If-Match', async () => {
    const calls = stubApi(incidentRoutes(processed));
    renderApp('/su-co/SC-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Khiếu nại' }));
    await userEvent.click(screen.getByRole('button', { name: 'Gửi khiếu nại' }));
    expect(await screen.findByText('Hãy nêu lý do khiếu nại (ít nhất 5 ký tự).')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/^Lý do khiếu nại/), 'Xước đã có từ trước khi nhận xe');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi khiếu nại' }));
    expect(await screen.findByText('Đã tiếp nhận khiếu nại')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/disputes'))?.headers.get('If-Match')).toBe('"v3"');
  });

  it('hết hạn khiếu nại ẩn nút khiếu nại', async () => {
    stubApi(incidentRoutes({ ...processed, canDispute: false }));
    renderApp('/su-co/SC-1');
    expect(await screen.findByText('Đã hết hạn khiếu nại kết quả này.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Khiếu nại' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chấp nhận' })).toBeInTheDocument();
  });

  it.each([500000, 0, 2000000])('sau khiếu nại chỉ hiện khoản cuối cùng %i trong kết quả', async (amount) => {
    const message = 'Sự cố đã được xử lý, khoản khấu trừ 2.000.000 đ.';
    stubApi(incidentRoutes({
      ...processed, status: 'CLOSED', canDispute: false, canAccept: false,
      description: 'Hư hỏng phát hiện khi nhận lại: NGOAI_THAT.DEN, Nứt đèn',
      result: { ...processed.result, message, deductionAmount: amount },
      dispute: { status: 'RESOLVED', reason: 'Vết nứt có từ trước', response: 'Đã xem xét lại.' },
    }));
    renderApp('/su-co/SC-1');
    const result = await screen.findByRole('region', { name: 'Kết quả xử lý' });
    expect(result).toHaveTextContent(amount.toLocaleString('vi-VN') + ' đ');
    expect(result).not.toHaveTextContent(message);
    expect(screen.getByText(message)).not.toBeVisible();
    expect(screen.getByText(/Ngoại thất · Đèn, Nứt đèn/)).toBeVisible();
    await userEvent.click(screen.getByText('Thông báo ban đầu trước khiếu nại'));
    expect(screen.getByText(message)).toBeVisible();
  });

  it('khiếu nại đã được giải quyết hiện phản hồi', async () => {
    stubApi(incidentRoutes({ ...processed, status: 'DISPUTED', canDispute: false, canAccept: false, dispute: { status: 'RESOLVED', reason: 'Xước có từ trước', response: 'Giảm khoản khấu trừ còn 800.000 đ.' } }));
    renderApp('/su-co/SC-1');
    expect(await screen.findByText(/Giảm khoản khấu trừ còn 800.000 đ/)).toBeInTheDocument();
  });
});
