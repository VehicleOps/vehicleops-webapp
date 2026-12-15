import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRANCHES, VIOS, makeOrder, renderApp, stubApi, withSession } from '../test-utils';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const FROM = '2099-12-10T08:00';
const TO = '2099-12-12T08:00';
const QUERY = `branch=CN-Q1&from=${FROM}&to=${TO}`;
const QUOTE = {
  vehicleModelId: 'VIOS', pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1', pickupAt: '2099-12-10T01:00:00.000Z', returnAt: '2099-12-12T01:00:00.000Z',
  days: 2, dailyRate: 800000, rentalAmount: 1600000, depositAmount: 5000000, totalAmount: 6600000, priceListId: 'BG-1', priceListVersion: 1,
  quotedAt: '2099-01-01T00:00:00Z', holdMinutes: 15,
};

describe('KH-04 Tìm xe', () => {
  it('chưa có thời gian thì nhắc chọn, không gọi availability', async () => {
    const calls = stubApi(withSession(({ url }) => (url.pathname.endsWith('/branches') ? { body: BRANCHES } : undefined)));
    renderApp('/tim-xe');
    expect(await screen.findByText('Chọn thời gian nhận và trả xe')).toBeInTheDocument();
    expect(calls.some((c) => c.path.includes('/availability'))).toBe(false);
  });

  it('hiện mẫu xe còn trống, không có biển số, thẻ mang theo thời gian', async () => {
    stubApi(withSession(({ url }) => {
      if (url.pathname.endsWith('/branches')) return { body: BRANCHES };
      if (url.pathname.endsWith('/availability')) return { body: { items: [{ ...VIOS, available: true }], suggestions: [], alternativeBranchIds: [] } };
      return undefined;
    }));
    renderApp(`/tim-xe?${QUERY}`);
    const card = await screen.findByRole('link', { name: /Toyota Vios/ }, { timeout: 3000 });
    expect(within(card).getByText('Còn xe trống')).toBeInTheDocument();
    expect(within(card).getByText('Ô tô')).toBeInTheDocument();
    expect(card).toHaveAttribute('href', `/mau-xe/VIOS?branch=CN-Q1&from=${encodeURIComponent(FROM)}&to=${encodeURIComponent(TO)}`);
  });

  it('KH-04b: không có kết quả thì gợi ý chi nhánh khác', async () => {
    stubApi(withSession(({ url }) => {
      if (url.pathname.endsWith('/branches')) return { body: BRANCHES };
      if (url.pathname.endsWith('/availability')) return { body: { items: [], suggestions: [], alternativeBranchIds: ['CN-Q3'] } };
      return undefined;
    }));
    renderApp(`/tim-xe?${QUERY}`);
    expect(await screen.findByText('Không có mẫu xe trống', undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem Chi nhánh Quận 3' })).toBeInTheDocument();
  });

  it('thời gian trả không sau thời gian nhận thì báo lỗi dưới ô', async () => {
    stubApi(withSession(({ url }) => (url.pathname.endsWith('/branches') ? { body: BRANCHES } : undefined)));
    renderApp(`/tim-xe?branch=CN-Q1&from=${FROM}&to=2099-12-09T08:00`);
    expect(await screen.findByText('Thời gian trả xe phải sau thời gian nhận xe.')).toBeInTheDocument();
  });
});

describe('KH-06 Xác nhận đặt xe', () => {
  function handler(opts: { secondQuote?: typeof QUOTE } = {}) {
    let quotes = 0;
    return withSession(({ url, method }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/branches') return { body: BRANCHES };
      if (p === '/vehicle-models/VIOS') return { body: VIOS };
      if (p === '/rental-orders/quote') return { body: quotes++ === 0 ? QUOTE : (opts.secondQuote ?? QUOTE) };
      if (p === '/rental-orders' && method === 'POST') return { status: 202, body: { requestId: 'REQ-9', status: 'QUEUED' } };
      if (p === '/reservation-requests/REQ-9') return { body: { requestId: 'REQ-9', status: 'REJECTED', reason: 'NO_VEHICLE_AVAILABLE', suggestions: [] } };
      return undefined;
    });
  }

  it('hiện giá do API báo và gửi yêu cầu kèm Idempotency-Key', async () => {
    const calls = stubApi(handler());
    renderApp(`/dat-xe?model=VIOS&${QUERY}`);
    expect(await screen.findByText('6.600.000 đ')).toBeInTheDocument();
    expect(screen.getByText(/VNPay chưa khả dụng.*tiền mặt tại quầy/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu đặt xe' }));
    expect(await screen.findByText('Mẫu xe vừa hết xe')).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST' && c.path === '/rental-orders');
    expect(post?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
    expect(post?.body).toMatchObject({ vehicleModelId: 'VIOS', pickupBranchId: 'CN-Q1', priceListVersion: 1 });
  });

  it('KH-06b: giá đổi trước khi gửi thì dừng lại, hiện giá mới và chưa tạo đơn', async () => {
    const calls = stubApi(handler({ secondQuote: { ...QUOTE, totalAmount: 7000000, priceListVersion: 2 } }));
    renderApp(`/dat-xe?model=VIOS&${QUERY}`);
    await screen.findByText('6.600.000 đ');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu đặt xe' }));
    expect(await screen.findByText(/Giá vừa thay đổi/)).toBeInTheDocument();
    expect(await screen.findByText('7.000.000 đ')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/rental-orders')).toBe(false);
  });
});

describe('KH-07 Kết quả đặt xe', () => {
  const run = (body: unknown, order = makeOrder()) => {
    stubApi(withSession(({ url }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/reservation-requests/REQ-1') return { body };
      if (p === '/rental-orders/DT-002') return { body: order };
      return undefined;
    }));
    renderApp('/dat-xe/ket-qua/REQ-1');
  };

  it('đã xác nhận: dẫn tới ký hợp đồng và đặt cọc', async () => {
    run({ requestId: 'REQ-1', status: 'SUCCEEDED', rentalOrderId: 'DT-002', orderStatus: 'CONFIRMED' });
    expect(await screen.findByText('Đã giữ chỗ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ký hợp đồng và đặt cọc' })).toHaveAttribute('href', '/don/DT-002/hop-dong');
  });

  it('chờ duyệt: không nói lý do rủi ro', async () => {
    run({ requestId: 'REQ-1', status: 'SUCCEEDED', rentalOrderId: 'DT-002', orderStatus: 'PENDING_APPROVAL' }, makeOrder({ status: 'PENDING_APPROVAL' }));
    expect(await screen.findByText('Chờ cơ sở xác nhận')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/rủi ro|AI/i);
  });

  it('hết xe: liệt kê mẫu tương tự', async () => {
    run({ requestId: 'REQ-1', status: 'REJECTED', reason: 'NO_VEHICLE_AVAILABLE', suggestions: [{ vehicleModelId: 'ACCENT', name: 'Hyundai Accent', dailyRate: 850000 }] });
    expect(await screen.findByText('Mẫu xe vừa hết xe')).toBeInTheDocument();
    expect(screen.getByText('Hyundai Accent')).toBeInTheDocument();
    expect(screen.getByText('850.000 đ / ngày')).toBeInTheDocument();
  });
});

describe('KH-08 Hợp đồng và đặt cọc', () => {
  const contract = { rentalOrderId: 'DT-002', termsVersion: '2.1', accepted: false, sections: ['Thông tin bên thuê và phương tiện'] };

  it('sửa hồ sơ từ hợp đồng rồi quay về đúng đơn', async () => {
    stubApi(withSession(({ url }) => {
      if (url.pathname.endsWith('/rental-orders/DT-002')) return { body: makeOrder({ contractAccepted: false }) };
      if (url.pathname.endsWith('/rental-orders/DT-002/contract')) return { body: contract };
      return undefined;
    }));
    renderApp('/don/DT-002/hop-dong');
    await userEvent.click(await screen.findByText('Sửa thông tin'));
    await userEvent.click(await screen.findByRole('button', { name: 'Lưu' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Về hợp đồng' }));
    expect(await screen.findByRole('button', { name: 'Đồng ý hợp đồng' })).toBeInTheDocument();
  });

  it('nút đồng ý tắt tới khi đánh dấu; đồng ý gửi If-Match; sau đó mới thanh toán', async () => {
    vi.stubEnv('MODE', 'demo');
    let accepted = false;
    const calls = stubApi(withSession(({ url, method }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/rental-orders/DT-002' && method === 'GET') return { body: makeOrder({ contractAccepted: accepted }), headers: { ETag: '"v1"' } };
      if (p === '/rental-orders/DT-002/contract') return { body: contract };
      if (p === '/rental-orders/DT-002/contract/accept') { accepted = true; return { body: makeOrder({ contractAccepted: true }) }; }
      return undefined;
    }));
    renderApp('/don/DT-002/hop-dong');
    const accept = await screen.findByRole('button', { name: 'Đồng ý hợp đồng' });
    expect(accept).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Thanh toán qua VNPay' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(accept);
    expect(await screen.findByRole('button', { name: 'Thanh toán qua VNPay' })).toBeEnabled();
    expect(calls.find((c) => c.path.endsWith('/contract/accept'))?.headers.get('If-Match')).toBe('"v1"');
    expect(screen.getByRole('button', { name: 'Quay lại' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hủy đơn' })).toBeInTheDocument();
  });

  it.each([
    ['SUCCEEDED', 'Đặt cọc thành công'],
    ['FAILED', 'Thanh toán chưa thành công'],
    ['EXPIRED', 'Hết thời hạn giữ chỗ'],
  ])('quay về từ VNPay với kết quả %s', async (status, title) => {
    vi.stubEnv('MODE', 'demo');
    stubApi(withSession(({ url }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/rental-orders/DT-002') return { body: makeOrder({ contractAccepted: true }) };
      if (p === '/rental-orders/DT-002/contract') return { body: { ...contract, accepted: true } };
      if (p === '/payments/TT-1') return { body: { id: 'TT-1', rentalOrderId: 'DT-002', purpose: 'DEPOSIT', amount: 5000000, status, depositStatus: 'X', orderStatus: 'CONFIRMED' } };
      return undefined;
    }));
    renderApp('/don/DT-002/hop-dong?paymentId=TT-1&vnp_ResponseCode=00');
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it.each(['HOLD_EXPIRED', 'Hết thời hạn giữ chỗ chờ đặt cọc'])('hết hạn giữ chỗ khóa thanh toán (%s)', async (cancelReason) => {
    stubApi(withSession(({ url }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/rental-orders/DT-002') return { body: makeOrder({ status: 'CANCELLED', cancelReason }) };
      if (p === '/rental-orders/DT-002/contract') return { body: contract };
      return undefined;
    }));
    renderApp('/don/DT-002/hop-dong');
    expect(await screen.findByText('Hết thời hạn giữ chỗ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thanh toán qua VNPay' })).not.toBeInTheDocument();
  });
});

describe('KH-09 và KH-11', () => {
  it.each([
    ['HOLD_EXPIRED', true],
    ['Hết thời hạn giữ chỗ chờ đặt cọc', true],
    ['Khách yêu cầu hủy', false],
  ] as const)('chi tiết đơn phân biệt hết hạn giữ chỗ (%s)', async (cancelReason, expired) => {
    const order = makeOrder({ status: 'CANCELLED', allowedActions: [], deposit: null, cancelReason });
    stubApi(withSession(({ url }) => url.pathname.endsWith('/rental-orders/DT-002') ? { body: order } : undefined));
    renderApp('/don/DT-002');
    expect(await screen.findByText('Đơn DT-002')).toBeInTheDocument();
    expect(!!screen.queryByText(/Đơn đã tự hủy vì hết thời hạn giữ chỗ/)).toBe(expired);
  });

  const list = (items: unknown[]) => ({ items, meta: { total: items.length, page: 1, pageSize: 20 } });

  it('chia đơn đang hiệu lực và đã kết thúc, nút theo trạng thái', async () => {
    stubApi(withSession(({ url }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/branches') return { body: BRANCHES };
      if (p === '/vehicle-models') return { body: { items: [VIOS] } };
      if (p === '/rental-orders') return { body: list([makeOrder(), makeOrder({ id: 'DT-001', status: 'SETTLED', allowedActions: [] })]) };
      return undefined;
    }));
    renderApp('/don');
    const active = await screen.findByRole('region', { name: 'Đang hiệu lực' });
    expect(within(active).getByRole('link', { name: 'Ký và đặt cọc' })).toHaveAttribute('href', '/don/DT-002/hop-dong');
    expect(within(active).getByRole('button', { name: 'Hủy' })).toBeInTheDocument();
    const finished = screen.getByRole('region', { name: 'Đã kết thúc' });
    expect(within(finished).getByText('Đã tất toán')).toBeInTheDocument();
    expect(within(finished).queryByRole('button', { name: 'Hủy' })).not.toBeInTheDocument();
  });

  it('danh sách rỗng dẫn tới Tìm xe', async () => {
    stubApi(withSession(({ url }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/branches') return { body: BRANCHES };
      if (p === '/vehicle-models') return { body: { items: [VIOS] } };
      if (p === '/rental-orders') return { body: list([]) };
      return undefined;
    }));
    renderApp('/don');
    expect(await screen.findByText('Bạn chưa có đơn nào')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Tìm xe' })).toHaveAttribute('href', '/tim-xe');
  });

  it.each([
    [5000000, 2400000],
    [5000000, 0],
    [0, 2400000],
    [0, 0],
  ])('phân biệt cọc chờ chi %i và tiền thuê chờ chi %i', async (pendingCashRefund, pendingRentalRefund) => {
    const deposit = { ...makeOrder().deposit, status: 'REFUNDED', refundAmount: 5000000 - pendingCashRefund };
    const order = makeOrder({ status: 'CANCELLED', allowedActions: [], rentalFeeDue: 0, deposit, pendingCashRefund, pendingRentalRefund });
    stubApi(withSession(({ url }) => url.pathname.endsWith('/rental-orders/DT-002') ? { body: order } : undefined));
    renderApp('/don/DT-002');
    expect(await screen.findByText('Đã hủy')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/v1/rental-orders/DT-002', expect.objectContaining({ cache: 'no-store' }));
    expect(!!screen.queryByText('Chờ hoàn cọc tại quầy · 5.000.000 đ')).toBe(pendingCashRefund > 0);
    expect(!!screen.queryByText('Chờ hoàn tiền thuê tại quầy · 2.400.000 đ')).toBe(pendingRentalRefund > 0);
    expect(!!screen.queryByText('Đã hoàn cọc')).toBe(pendingCashRefund === 0);
  });

  it('R13: có lịch sử khi tiền thuê còn phải thu bằng 0, không hứa hoàn lại dự phòng đã chi', async () => {
    const deposit = { ...makeOrder().deposit, status: 'REFUNDED', holdbackAmount: 1500000, refundAmount: 5000000 };
    stubApi(withSession(({ url }) => {
      if (url.pathname.endsWith('/rental-orders/DT-002')) return { body: makeOrder({ status: 'SETTLED', allowedActions: [], rentalFeeDue: 0, pendingCashRefund: 0, deposit }) };
      if (url.pathname.endsWith('/timeline')) return { body: { items: [{ at: '2026-12-14T03:00:00Z', actor: 'SYSTEM', label: 'Đã giải tỏa tiền cọc' }] } };
      return undefined;
    }));
    renderApp('/don/DT-002');
    expect(await screen.findByText(/Đã giải tỏa tiền cọc/)).toBeInTheDocument();
    expect(screen.getByText('Còn giữ dự phòng').nextElementSibling).toHaveTextContent('0 đ');
    expect(screen.getByText('Chờ chi tại quầy').nextElementSibling).toHaveTextContent('0 đ');
    expect(screen.queryByText(/1\.500\.000 đ/)).not.toBeInTheDocument();
  });

  it('không đòi nợ sau khi khách trả đủ trước lúc tất toán', async () => {
    const deposit = { ...makeOrder().deposit, status: 'DEBT', debtAmount: 0 };
    stubApi(withSession(({ url }) => url.pathname.endsWith('/rental-orders/DT-002')
      ? { body: makeOrder({ status: 'OPERATIONALLY_CLOSED', allowedActions: [], rentalFeeDue: 0, deposit }) } : undefined));
    renderApp('/don/DT-002');
    expect(await screen.findByText('Đã trả đủ công nợ, chờ tất toán')).toBeInTheDocument();
    expect(screen.queryByText(/Còn công nợ|Bạn còn nợ/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thanh toán' })).not.toBeInTheDocument();
  });

  function cancelHandler(quote: Record<string, unknown>) {
    let cancelled = false;
    return withSession(({ url, method }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/branches') return { body: BRANCHES };
      if (p === '/vehicle-models') return { body: { items: [VIOS] } };
      if (p === '/rental-orders/DT-002' && method === 'GET') return { body: cancelled ? makeOrder({ status: 'CANCELLED', deposit: null, pendingCashRefund: Number(quote.refundAmount) }) : makeOrder(), headers: { ETag: '"v1"' } };
      if (p === '/rental-orders/DT-002/timeline') return { body: { items: [] } };
      if (p === '/rental-orders/DT-002/cancellation-quote') return { body: { rentalOrderId: 'DT-002', policy: { H: 24, forfeitRate: 20 }, ...quote } };
      if (p === '/rental-orders/DT-002/cancel') {
        cancelled = true;
        return { body: makeOrder({ status: 'CANCELLED' }) };
      }
      return undefined;
    });
  }

  it('hủy đơn đã cọc hiện số tiền hoàn và mất do API tính, gửi If-Match', async () => {
    const calls = stubApi(cancelHandler({ cancellable: true, depositPaid: 5000000, forfeitAmount: 1000000, refundAmount: 4000000 }));
    renderApp('/don/DT-002');
    await userEvent.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('4.000.000 đ')).toBeInTheDocument();
    expect(within(dialog).getByText('1.000.000 đ')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Hủy đơn' }));
    await screen.findByRole('heading', { name: 'Đã hủy đơn' });
    expect(screen.getByText('Chờ hoàn cọc tại quầy · 4.000.000 đ')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/cancel'))?.headers.get('If-Match')).toBe('"v1"');
  });

  it('hủy đơn chưa cọc không phát sinh tiền', async () => {
    stubApi(cancelHandler({ cancellable: true, depositPaid: 0, forfeitAmount: 0, refundAmount: 0 }));
    renderApp('/don/DT-002');
    await userEvent.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Đơn chưa đặt cọc nên không phát sinh khoản tiền nào.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Hủy đơn' }));
    expect(await screen.findByText('Không có khoản tiền nào đang chờ hoàn.')).toBeInTheDocument();
  });

  it('mở trực tiếp kết quả hủy không báo thành công cho đơn còn hiệu lực', async () => {
    stubApi(withSession(({ url }) => url.pathname.endsWith('/rental-orders/DT-002') ? { body: makeOrder({ status: 'CONFIRMED' }) } : undefined));
    renderApp('/don/DT-002/da-huy');
    expect(await screen.findByText('Đơn chưa hủy')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem chi tiết đơn' })).toHaveAttribute('href', '/don/DT-002');
  });

  it('sau khi chi cọc vẫn thấy khoản tiền thuê chờ hoàn khi tải lại', async () => {
    const order = makeOrder({ status: 'CANCELLED', pendingCashRefund: 0, pendingRentalRefund: 800000 });
    stubApi(withSession(({ url }) => url.pathname.endsWith('/rental-orders/DT-002') ? { body: order } : undefined));
    renderApp('/don/DT-002/da-huy');
    expect(await screen.findByText('Chờ hoàn tiền thuê tại quầy · 800.000 đ')).toBeInTheDocument();
  });

  it('không hủy được thì chỉ có nút đóng', async () => {
    stubApi(cancelHandler({ cancellable: false, depositPaid: 5000000, forfeitAmount: 0, refundAmount: 0 }));
    renderApp('/don/DT-002');
    await userEvent.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Không thể hủy đơn')).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).queryByRole('button', { name: /^Hủy đơn$/ })).not.toBeInTheDocument());
  });
});
