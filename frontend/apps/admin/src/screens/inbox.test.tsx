import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const item = (over: Record<string, unknown> = {}) => ({ type: 'PENDING_APPROVAL', entityType: 'RentalOrder', entityId: 'DT-9', branchId: 'CN-Q1', summary: 'Đơn chờ duyệt, mẫu Toyota Vios', priority: 'URGENT', sentAt: '2026-12-06T08:00:00+07:00', ...over });
const inbox = (items: unknown[], counts: Record<string, number> = {}) => ({ items, meta: { total: items.length, countsByType: counts, totalPending: items.length } });

const order = { id: 'DT-9', status: 'PENDING_APPROVAL', version: 1, customerId: 'KH-1', channel: 'ONLINE', createdAt: '2026-12-06T08:00:00+07:00', vehicleModelId: 'VIOS', vehicleId: null,
  pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1', pickupAt: '2099-12-10T08:00:00+07:00', returnAt: '2099-12-12T08:00:00+07:00',
  priceSnapshot: { dailyRate: 800000, days: 2, rentalAmount: 1600000, depositAmount: 5000000 }, allowedActions: ['approve', 'reject'] };
const history = { customer: { id: 'KH-1', fullName: 'Lê Thảo' }, summary: { totalOrders: 3, completedOrders: 1, lateReturns: 2, cancelledOrders: 0, incidents: 1, outstandingDebt: 0 },
  items: [{ rentalOrderId: 'DT-1', status: 'SETTLED', pickupAt: '2026-10-01T08:00:00+07:00', returnAt: '2026-10-02T08:00:00+07:00', rentalAmount: 800000, lateFee: 0 }],
  riskAssessment: { score: 45, threshold: 30, requiresApproval: true, source: 'BONUS_MALUS', factors: [{ code: 'LATE_RETURNS', count: 2 }, { code: 'OUTSTANDING_DEBT', amount: 0 }] } };

const orderHandler = (extra?: Handler): Handler => (r) => {
  if (r.path === '/decision-inbox') return { body: inbox([item()], { PENDING_APPROVAL: 1 }) };
  if (r.path === '/rental-orders/DT-9') return { body: order, headers: { ETag: '"o1"' } };
  if (r.path === '/customers/KH-1/rental-history') return { body: history };
  if (r.path === '/vehicle-models') return { body: { items: [{ id: 'VIOS', name: 'Toyota Vios' }] } };
  return extra?.(r);
};

describe('QT-01 Hộp thư quyết định', () => {
  it('hiện mục với giờ gửi, thời gian tương đối, mức ưu tiên và số chưa xử lý; rỗng thì báo hết việc', async () => {
    stubApi(({ path }) => (path === '/decision-inbox' ? { body: inbox([item(), item({ type: 'AI_PROPOSAL', entityId: 'SC-1', summary: 'Đề xuất phương án sự cố DAMAGE', priority: 'MOST_URGENT' })], { PENDING_APPROVAL: 1, AI_PROPOSAL: 1 }) } : undefined));
    renderApp('/hop-thu');
    const row = (await screen.findByText('DT-9')).closest('a')!;
    expect(within(row).getByText('Đơn chờ duyệt')).toBeInTheDocument();
    expect(within(row).getByText('Khẩn')).toBeInTheDocument();
    expect(within(row).getByText(/Gửi lúc 08:00 06\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/Đề xuất phương án sự cố hư hỏng, va quệt/i)).toBeInTheDocument();
    expect(screen.queryByText(/DAMAGE/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Hộp thư quyết định.*2 việc chưa xử lý/ })).toBeInTheDocument();
  });

  it('không còn việc thì hiện trạng thái rỗng', async () => {
    stubApi(({ path }) => (path === '/decision-inbox' ? { body: inbox([]) } : undefined));
    renderApp('/hop-thu');
    expect(await screen.findByText('Không còn việc cần quyết định')).toBeInTheDocument();
  });

  it('lọc theo loại và theo chi nhánh gửi tham số lên API', async () => {
    const calls = stubApi(({ path }) => (path === '/decision-inbox' ? { body: inbox([item(), item({ type: 'DISPUTE', entityId: 'SC-2', summary: 'Khách khiếu nại' })], { PENDING_APPROVAL: 1, DISPUTE: 1 }) } : undefined));
    renderApp('/hop-thu');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Khiếu nại (1)' }));
    expect(screen.queryByText('DT-9')).not.toBeInTheDocument();
    expect(screen.getByText('SC-2')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Chi nhánh' }), 'CN-Q3');
    await waitFor(() => expect(calls.some((c) => c.path === '/decision-inbox' && c.url.searchParams.get('branchId') === 'CN-Q3')).toBe(true));
  });

  it('mục đã được người khác xử lý thì báo thay vì để trống', async () => {
    stubApi(({ path }) => (path === '/decision-inbox' ? { body: inbox([]) } : undefined));
    renderApp('/hop-thu/PENDING_APPROVAL~DT-9');
    expect(await screen.findByText('Mục này đã được xử lý')).toBeInTheDocument();
  });
});

describe('QT-02 Xét duyệt đơn chờ duyệt', () => {
  it('hiện khối AI, yếu tố rủi ro, nguồn và lịch sử thuê', async () => {
    stubApi(orderHandler());
    renderApp('/hop-thu/PENDING_APPROVAL~DT-9');
    expect(await screen.findByLabelText('Tỷ lệ rủi ro 45%')).toBeInTheDocument();
    expect(screen.getByText(/Ngưỡng chuyển sang chờ duyệt: 30%/)).toBeInTheDocument();
    expect(screen.getByText('Số lần trả xe trễ: 2')).toBeInTheDocument();
    expect(screen.getByText('Lê Thảo')).toBeInTheDocument();
    expect(screen.getByText(/3 đơn, 1 hoàn tất, 2 lần trả trễ/)).toBeInTheDocument();
  });

  it('duyệt gửi If-Match, chờ kết quả bất đồng bộ rồi báo đã duyệt', async () => {
    const calls = stubApi(orderHandler((r) => {
      if (r.path === '/rental-orders/DT-9/approve') return { status: 202, body: { requestId: 'REQ-1', status: 'QUEUED' } };
      if (r.path === '/reservation-requests/REQ-1') return { body: { requestId: 'REQ-1', status: 'SUCCEEDED', rentalOrderId: 'DT-9', orderStatus: 'CONFIRMED' } };
      return undefined;
    }));
    renderApp('/hop-thu/PENDING_APPROVAL~DT-9');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Duyệt đơn' }));
    expect(await screen.findByText(/Đã duyệt đơn\. Khách có thể ký hợp đồng/)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/approve'))?.headers.get('If-Match')).toBe('"o1"');
  });

  it('hết xe trống thì chặn duyệt và gợi ý từ chối (QT-02b)', async () => {
    stubApi(orderHandler((r) => {
      if (r.path === '/rental-orders/DT-9/approve') return { status: 202, body: { requestId: 'REQ-2' } };
      if (r.path === '/reservation-requests/REQ-2') return { body: { requestId: 'REQ-2', status: 'REJECTED', reason: 'NO_VEHICLE_AVAILABLE' } };
      return undefined;
    }));
    renderApp('/hop-thu/PENDING_APPROVAL~DT-9');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Duyệt đơn' }));
    expect(await screen.findByText(/Mẫu xe đã hết xe trống/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Duyệt đơn' })).toBeDisabled();
  });

  it('từ chối bắt buộc lý do và gửi nội dung trung tính cho khách', async () => {
    const calls = stubApi(orderHandler((r) => (r.path === '/rental-orders/DT-9/reject' ? { body: { ...order, status: 'REJECTED' } } : undefined)));
    renderApp('/hop-thu/PENDING_APPROVAL~DT-9');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Từ chối' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Từ chối đơn' }));
    expect(calls.some((c) => c.path.endsWith('/reject'))).toBe(false);
    await user.type(within(dialog).getByLabelText(/Lý do từ chối/), 'Hồ sơ chưa rõ');
    await user.click(within(dialog).getByRole('button', { name: 'Từ chối đơn' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/reject'))?.body).toEqual({ reason: 'Hồ sơ chưa rõ', customerMessage: 'Vui lòng chọn khung giờ hoặc mẫu xe khác.' }));
  });
});
