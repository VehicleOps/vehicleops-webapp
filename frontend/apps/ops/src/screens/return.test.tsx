import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOrder, renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

it('quyết toán phẳng phân biệt tiền thuê, khoản chờ thu và phần giữ dự phòng', async () => {
  stubApi(({ path }) => {
    if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'OPERATIONALLY_CLOSED', lateFee: 90000 }) };
    if (path.endsWith('/deposit')) return { body: {
      status: 'HOLDBACK', amount: 5000000, holdbackAmount: 500000, awaitingIncident: true,
      deductedAmount: 0, debtAmount: 0, refundAmount: 0, pendingCashRefund: 4500000,
      deductions: [{ id: 'P-1', kind: 'RENTAL', status: 'PAID', amount: 1200000 }, { id: 'P-2', kind: 'LATE_FEE', status: 'PENDING', amount: 90000 }],
    } };
    if (path === '/refunds') return { body: { items: [] } };
    return undefined;
  });
  renderApp('/don/DT-1/quyet-toan');
  expect(await screen.findByText('Tiền thuê đã trả')).toBeInTheDocument();
  expect(screen.getByText('Đang chờ xử lý sự cố')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Thu phí trả trễ/ })).toHaveAttribute('href', '/don/DT-1/thu-tien?muc=phi&phi=P-2');
});

const inProgress = makeOrder({ status: 'IN_PROGRESS', allowedActions: ['return', 'extend'], returnAt: '2099-12-12T08:00:00+07:00', deposit: { id: 'D', status: 'HELD', amount: 5000000, holdbackAmount: 0, debtAmount: 0, refundAmount: 0 } });
const orderOnly = (o: unknown): Handler => ({ path }) => (path === '/rental-orders/DT-1' ? { body: o, headers: { ETag: '"v1"' } } : undefined);

describe('TN-04 → nhận lại', () => {
  it('đơn đang thuê có nút Nhận lại xe', async () => {
    stubApi(orderOnly(inProgress));
    renderApp('/don/DT-1');
    expect(await screen.findByRole('link', { name: 'Nhận lại xe' })).toHaveAttribute('href', '/don/DT-1/nhan-lai');
  });
});

describe('TN-08a Nhận lại xe', () => {
  it('nhập số km và mức năng lượng hợp lệ mới nhận lại được; gửi If-Match và sang lập biên bản', async () => {
    const calls = stubApi((r) => (r.path === '/rental-orders/DT-1/return' ? { body: { lateFee: 0 } } : orderOnly(inProgress)(r)));
    renderApp('/don/DT-1/nhan-lai');
    const user = userEvent.setup();
    const submit = await screen.findByRole('button', { name: 'Nhận lại xe' });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText(/Số km hiện tại/), '15200');
    await user.type(screen.getByLabelText(/Mức nhiên liệu hoặc pin/), '150');
    expect(submit).toBeDisabled();
    expect(screen.getByText('Nhập mức từ 0 đến 100.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/Mức nhiên liệu hoặc pin/));
    await user.type(screen.getByLabelText(/Mức nhiên liệu hoặc pin/), '60');
    await user.click(submit);
    expect(await screen.findByText(/Đã nhận lại xe lúc/)).toBeInTheDocument();
    const call = calls.find((c) => c.path.endsWith('/return'));
    expect(call?.body).toEqual({ odo: 15200, energyLevel: 60 });
    expect(call?.headers.get('If-Match')).toBe('"v1"');
    await user.click(screen.getByRole('button', { name: 'Lập biên bản nhận lại' }));
    expect(await screen.findByRole('heading', { name: 'Biên bản nhận lại' }, { timeout: 4000 })).toBeInTheDocument();
    expect(await screen.findByLabelText('Số km hiện tại', undefined, { timeout: 4000 })).toHaveValue('15200');
  });

  it('người trả xe khác khách được gửi kèm; một ký tự thì chưa cho nhận', async () => {
    const calls = stubApi((r) => (r.path === '/rental-orders/DT-1/return' ? { body: { lateFee: 0 } } : orderOnly(inProgress)(r)));
    renderApp('/don/DT-1/nhan-lai');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Số km hiện tại/), '15200');
    await user.type(screen.getByLabelText(/Mức nhiên liệu hoặc pin/), '60');
    await user.type(screen.getByLabelText(/Người trả xe/), 'V');
    expect(screen.getByRole('button', { name: 'Nhận lại xe' })).toBeDisabled();
    await user.type(screen.getByLabelText(/Người trả xe/), 'ũ Hà ');
    await user.click(screen.getByRole('button', { name: 'Nhận lại xe' }));
    await screen.findByText(/Đã nhận lại xe lúc/);
    expect(calls.find((c) => c.path.endsWith('/return'))?.body).toEqual({ odo: 15200, energyLevel: 60, returnedByName: 'Vũ Hà' });
  });

  it('số km nhỏ hơn lần ghi trước thì báo lỗi tại ô', async () => {
    stubApi((r) => (r.path === '/rental-orders/DT-1/return'
      ? { status: 400, body: { status: 400, code: 'VALIDATION_ERROR', errors: [{ field: 'odo', code: 'LESS_THAN_PREVIOUS' }] } }
      : orderOnly(inProgress)(r)));
    renderApp('/don/DT-1/nhan-lai');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Số km hiện tại/), '10');
    await user.type(screen.getByLabelText(/Mức nhiên liệu hoặc pin/), '50');
    await user.click(screen.getByRole('button', { name: 'Nhận lại xe' }));
    expect(await screen.findByText('Số km không được nhỏ hơn số km đã ghi trước đó.')).toBeInTheDocument();
  });

  it('đơn quá hạn có banner trễ; phí trễ do API trả hiện sau khi nhận lại', async () => {
    const overdue = makeOrder({ status: 'OVERDUE', allowedActions: ['return'], returnAt: '2000-01-01T08:00:00+07:00' });
    stubApi((r) => (r.path === '/rental-orders/DT-1/return' ? { body: { lateFee: 120000 } } : orderOnly(overdue)(r)));
    renderApp('/don/DT-1/nhan-lai');
    const user = userEvent.setup();
    expect(await screen.findByText(/Khách trả trễ so với giờ trả/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Số km hiện tại/), '20000');
    await user.type(screen.getByLabelText(/Mức nhiên liệu hoặc pin/), '40');
    await user.click(screen.getByRole('button', { name: 'Nhận lại xe' }));
    expect(await screen.findByText(/Phí trả xe trễ 120\.000/)).toBeInTheDocument();
  });
});

describe('TN-13 Kết quả đối chiếu', () => {
  it('không có khác biệt thì báo không phát hiện; có khác biệt thì liệt kê và dẫn tới sự cố', async () => {
    stubApi(({ path }) => (path === '/inspections/BB-1/diff'
      ? { body: { differences: [{ group: 'NGOAI_THAT', code: 'VO', before: 'OK', after: 'DAMAGED', note: 'Trầy cản', photoFileIds: ['F-1'] }], odoDelta: 120 } }
      : undefined));
    renderApp('/don/DT-1/doi-chieu?bb=BB-1');
    const table = await screen.findByRole('region', { name: 'Khác biệt' });
    expect(within(table).getByText('Hư hỏng')).toBeInTheDocument();
    expect(screen.getByText('Khách đã đi 120 km trong lượt thuê.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem sự cố' })).toHaveAttribute('href', '/su-co');
    expect(screen.getByRole('button', { name: 'Tiếp: quyết toán' })).toBeInTheDocument();
  });

  it('không khác biệt', async () => {
    stubApi(({ path }) => (path === '/inspections/BB-2/diff' ? { body: { differences: [], odoDelta: 30 } } : undefined));
    renderApp('/don/DT-1/doi-chieu?bb=BB-2');
    expect(await screen.findByText(/Không phát hiện khác biệt/)).toBeInTheDocument();
  });
});

describe('TN-08b/c/d Quyết toán', () => {
  const settle = (deposit: Record<string, unknown>, deductions: unknown[] = [], lateFee = 0): Handler => ({ path }) => {
    if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'OPERATIONALLY_CLOSED', allowedActions: [] }), headers: { ETag: '"v1"' } };
    if (path === '/rental-orders/DT-1/deposit') return { body: { rentalOrderId: 'DT-1', deposit: { id: 'D', amount: 5000000, holdbackAmount: 0, debtAmount: 0, refundAmount: 0, deductedAmount: 0, ...deposit }, deductions, refunds: [], lateFee } };
    return undefined;
  };

  it('c: đủ cọc thì hiện hoàn lại, giữ dự phòng và lối sang kiểm tra sẵn sàng', async () => {
    stubApi(settle({ status: 'HOLDBACK', deductedAmount: 700000, holdbackAmount: 1500000, holdbackUntil: '2099-12-30T00:00:00+07:00', refundAmount: 2800000 },
      [{ id: 'X1', kind: 'DAMAGE', incidentId: 'SC-1', reason: 'Sửa cản trước', amount: 700000, status: 'APPLIED' }]));
    renderApp('/don/DT-1/quyet-toan');
    expect(await screen.findByText('Sửa cản trước')).toBeInTheDocument();
    expect(screen.getByText('Giữ cọc dự phòng', { selector: 'dt' })).toBeInTheDocument();
    expect(screen.getByText('Đã quyết toán, chờ hoàn tiền cho khách.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kiểm tra sẵn sàng' })).toHaveAttribute('href', '/xe/V-1/san-sang');
    expect(screen.queryByRole('link', { name: 'Thu tiền tại quầy' })).not.toBeInTheDocument();
  });

  // Mock bọc cọc trong `deposit`; back-end thật trả phẳng, có `pendingCashRefund`.
  const held = { id: 'D', amount: 5000000, status: 'HOLDBACK', holdbackAmount: 5000000, holdbackUntil: '2099-12-30T00:00:00+07:00', refundAmount: 0, debtAmount: 0, deductedAmount: 0, awaitingIncident: true };
  it.each([
    ['mock', { rentalOrderId: 'DT-1', deposit: held, deductions: [], refunds: [], lateFee: 0 }],
    ['back-end thật', { ...held, rentalOrderId: 'DT-1', heldAmount: 5000000, deductions: [], pendingCashRefund: 0, pendingRentalRefund: 0 }],
  ])('còn sự cố chờ xử lý (%s): nói rõ lý do giữ cọc, không báo chờ hoàn tiền', async (_name, body) => {
    stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'OPERATIONALLY_CLOSED', allowedActions: [] }), headers: { ETag: '"v1"' } };
      if (path === '/rental-orders/DT-1/deposit') return { body };
      return undefined;
    });
    renderApp('/don/DT-1/quyet-toan');
    expect(await screen.findByText('Phần cọc này đang được giữ để chờ kết quả xử lý sự cố.')).toBeInTheDocument();
    expect(screen.queryByText(/vi phạm giao thông/)).not.toBeInTheDocument();
    expect(screen.queryByText(/chờ hoàn tiền/)).not.toBeInTheDocument();
  });

  it('d: khách còn thiếu thì có lối thu tiền công nợ', async () => {
    stubApi(settle({ status: 'DEBT', deductedAmount: 5000000, debtAmount: 300000 }));
    renderApp('/don/DT-1/quyet-toan');
    expect(await screen.findByText(/Khách còn thiếu/, { selector: 'dt' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Thu tiền tại quầy' })).toHaveAttribute('href', '/don/DT-1/thu-tien?muc=cong-no');
  });

  it('chưa quyết toán khi biên bản nhận lại chưa được khách xác nhận', async () => {
    stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder({ status: 'RETURNED', allowedActions: [] }), headers: { ETag: '"v1"' } };
      if (path === '/rental-orders/DT-1/deposit') return { body: { rentalOrderId: 'DT-1', deposit: null, deductions: [], refunds: [], lateFee: 0 } };
      return undefined;
    });
    renderApp('/don/DT-1/quyet-toan');
    expect(await screen.findByText(/Chưa quyết toán/)).toBeInTheDocument();
  });
});
