import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const inbox = (type: string, entityId: string, entityType: string) => ({
  items: [{ type, entityType, entityId, branchId: 'CN-Q1', typeLabel: 'x', summary: 'x', priority: 'URGENT', sentAt: '2026-12-06T08:00:00+07:00' }],
  meta: { total: 1, countsByType: { [type]: 1 }, totalPending: 1 },
});
const withInbox = (type: string, id: string, et: string, h: Handler): Handler => (r) => (r.path === '/decision-inbox' ? { body: inbox(type, id, et) } : h(r));

describe('QT-07 Giải quyết khiếu nại', () => {
  const incident = { id: 'SC-1', status: 'DISPUTED', version: 3, type: 'DAMAGE', typeLabel: 'Hư hỏng', customerName: 'Lê Thảo', vehiclePlate: '51A-123.45', allowedActions: ['resolve'], blockedActions: [],
    decision: { action: 'Khấu trừ theo biên bản', deductionAmount: 1500000 }, disputes: [{ id: 'KN-1', reason: 'Vết trầy có từ trước', photoFileIds: ['F1'], status: 'OPEN', createdAt: '2026-12-06T09:00:00+07:00' }] };
  const h = (extra?: Handler) => withInbox('DISPUTE', 'SC-1', 'Incident', (r) => (r.path === '/incidents/SC-1' ? { body: incident, headers: { ETag: '"i3"' } } : extra?.(r)));

  it('hiện kết quả ban đầu và nội dung khiếu nại; điều chỉnh chỉ được giảm', async () => {
    const calls = stubApi(h((r) => (r.path === '/incidents/SC-1/resolve' ? { body: {} } : undefined)));
    renderApp('/hop-thu/DISPUTE~SC-1');
    const user = userEvent.setup();
    expect(await screen.findByText('Vết trầy có từ trước')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Quyết định'), 'ADJUST');
    await user.type(screen.getByLabelText(/Số tiền khấu trừ mới/), '2000000');
    expect(screen.getByText('Nhập số không vượt khoản khấu trừ hiện tại.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ghi nhận quyết định' })).toBeDisabled();
    await user.clear(screen.getByLabelText(/Số tiền khấu trừ mới/));
    await user.type(screen.getByLabelText(/Số tiền khấu trừ mới/), '1000000');
    await user.click(screen.getByRole('button', { name: 'Ghi nhận quyết định' }));
    expect(await screen.findByText(/Khách nhận thông báo kết quả khiếu nại/)).toBeInTheDocument();
    const call = calls.find((c) => c.path.endsWith('/resolve'));
    expect(call?.body).toEqual({ outcome: 'ADJUST', newAmount: 1000000 });
    expect(call?.headers.get('If-Match')).toBe('"i3"');
  });
});

describe('QT-08 Quyết định bảo dưỡng', () => {
  const mo = { id: 'BD-1', vehicleId: 'V-1', branchId: 'CN-Q1', reason: 'Thay má phanh', source: 'MANUAL', status: 'IN_PROGRESS', version: 2, createdAt: '2026-12-01T08:00:00+07:00', consecutive: 3, needsRomAttention: true, assigneeId: null };
  const h = (extra?: Handler) => withInbox('MAINTENANCE_FLAG', 'BD-1', 'MaintenanceOrder', (r) => {
    if (r.path === '/maintenance-orders/BD-1') return { body: mo, headers: { ETag: '"m2"' } };
    if (r.path === '/maintenance-orders') return { body: { items: [mo] } };
    if (r.path === '/vehicles/V-1') return { body: { id: 'V-1', plate: '51A-123.45', modelName: 'Toyota Vios', status: 'MAINTENANCE', branchId: 'CN-Q1', odo: 1 } };
    return extra?.(r);
  });

  it('tiếp tục sửa gửi lý do; thanh lý phải qua hộp thoại cảnh báo', async () => {
    const calls = stubApi(h((r) => (r.path === '/maintenance-orders/BD-1/decision' ? { body: {} } : undefined)));
    renderApp('/hop-thu/MAINTENANCE_FLAG~BD-1');
    const user = userEvent.setup();
    expect(await screen.findByText(/chạm ngưỡng lệnh bảo dưỡng liên tiếp/)).toBeInTheDocument();
    expect(await screen.findByText('Toyota Vios · 51A-123.45')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Lý do/), 'Chi phí còn hợp lý');
    await user.selectOptions(screen.getByLabelText('Quyết định'), 'RETIRE');
    await user.click(screen.getByRole('button', { name: 'Lưu quyết định' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Thanh lý xe' }));
    expect(await screen.findByText(/Đã thanh lý xe và hủy lệnh bảo dưỡng./)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/decision'))?.body).toEqual({ decision: 'RETIRE', reason: 'Chi phí còn hợp lý' });
  });
});

describe('QT-22 Công nợ quá hạn', () => {
  const dep = (over: Record<string, unknown> = {}) => ({ id: 'DEP-1', rentalOrderId: 'DT-1', status: 'DEBT', amount: 5000000, deductedAmount: 5000000, holdbackAmount: 0, holdbackUntil: null, debtAmount: 300000, debtSince: '2026-11-01T08:00:00+07:00', overdueDate: true, overdueDebt: true, version: 1, deductions: [{ id: 'X1', reason: 'Sửa cản', amount: 700000, status: 'APPLIED' }], ...over });
  const h = (d: unknown, extra?: Handler) => withInbox('OVERDUE_DEBT', 'DEP-1', 'Deposit', (r) => (r.path === '/deposits/DEP-1' ? { body: d, headers: { ETag: '"d1"' } } : extra?.(r)));

  it('xóa nợ bắt buộc lý do, gửi If-Match và báo kết quả', async () => {
    const calls = stubApi(h(dep(), (r) => (r.path === '/deposits/DEP-1/write-off' ? { body: dep({ status: 'WRITTEN_OFF' }) } : undefined)));
    renderApp('/hop-thu/OVERDUE_DEBT~DEP-1');
    const user = userEvent.setup();
    expect(await screen.findByText('300.000 đ')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xác nhận xóa nợ' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xóa nợ' }));
    expect(calls.some((c) => c.path.endsWith('/write-off'))).toBe(false);
    await user.type(within(dialog).getByLabelText(/Lý do xóa nợ/), 'Không liên lạc được khách');
    await user.click(within(dialog).getByRole('button', { name: 'Xóa nợ' }));
    expect(await screen.findByText(/Đã xóa nợ, khoản còn lại chuyển thu ngoài hệ thống/)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/write-off'))?.headers.get('If-Match')).toBe('"d1"');
  });

  it('còn trong thời gian giữ cọc dự phòng thì không cho xóa nợ', async () => {
    stubApi(h(dep({ overdueDebt: false })));
    renderApp('/hop-thu/OVERDUE_DEBT~DEP-1');
    expect(await screen.findByText(/còn trong thời gian giữ cọc dự phòng/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác nhận xóa nợ' })).toBeDisabled();
  });
});

describe('QT-23 Biên bản nhận lại bị phản đối', () => {
  const insp = { id: 'BB-2', rentalOrderId: 'DT-1', type: 'RETURN', status: 'RECORDED', version: 4, sections: {}, objection: { reason: 'Vết trầy đã có từ trước', by: 'KH-1', at: '2026-12-06T10:00:00+07:00', count: 1 } };
  const h = (extra?: Handler) => withInbox('INSPECTION_OBJECTION', 'BB-2', 'Inspection', (r) => {
    if (r.path === '/inspections/BB-2') return { body: insp, headers: { ETag: '"b4"' } };
    if (r.path === '/inspections/BB-2/diff') return { body: { differences: [{ group: 'NGOAI_THAT', code: 'VO', before: 'OK', after: 'DAMAGED', note: null }], odoDelta: 100 } };
    return extra?.(r);
  });

  it('hiện lý do phản đối và khác biệt; xác nhận có phản đối gửi ghi chú', async () => {
    const calls = stubApi(h((r) => (r.path === '/inspections/BB-2/confirm-with-objection' ? { body: {} } : undefined)));
    renderApp('/hop-thu/INSPECTION_OBJECTION~BB-2');
    const user = userEvent.setup();
    expect(await screen.findByText('Vết trầy đã có từ trước')).toBeInTheDocument();
    expect(await screen.findByText('Hư hỏng')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Ghi chú của quản lý/), 'Ghi nhận phản đối của khách');
    await user.click(screen.getByRole('button', { name: 'Ra quyết định' }));
    expect(await screen.findByText(/Đã xác nhận biên bản có phản đối/)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/confirm-with-objection'))?.body).toEqual({ note: 'Ghi nhận phản đối của khách' });
  });

  it('yêu cầu lập lại dùng đường dẫn riêng', async () => {
    const calls = stubApi(h((r) => (r.path === '/inspections/BB-2/request-revision' ? { body: {} } : undefined)));
    renderApp('/hop-thu/INSPECTION_OBJECTION~BB-2');
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText('Quyết định'), 'request-revision');
    await user.type(screen.getByLabelText(/Ghi chú của quản lý/), 'Chụp lại ngoại thất');
    await user.click(screen.getByRole('button', { name: 'Ra quyết định' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/request-revision'))).toBe(true));
  });
});

describe('QT-08a Cờ đến hạn bảo dưỡng', () => {
  const veh = { id: 'V-1', plate: '51A-123.45', modelName: 'Toyota Vios', status: 'AVAILABLE', branchId: 'CN-Q1', odo: 15200, maintenanceDue: true };
  const h = (extra?: Handler) => withInbox('MAINTENANCE_FLAG', 'V-1', 'Vehicle', (r) => {
    if (r.path === '/vehicles/V-1') return { body: veh, headers: { ETag: '"v1"' } };
    if (r.path === '/maintenance-orders') return r.method === 'GET' ? { body: { items: [] } } : { status: 201, body: { id: 'BD-9' } };
    return extra?.(r);
  });
  const flagged = (r: { path: string }) => (r.path === '/decision-inbox' ? { body: { items: [{ type: 'MAINTENANCE_FLAG', flagKind: 'DUE', entityType: 'Vehicle', entityId: 'V-1', branchId: 'CN-Q1', summary: 'x', priority: 'URGENT', sentAt: '2026-12-06T08:00:00+07:00' }], meta: { total: 1, countsByType: { MAINTENANCE_FLAG: 1 }, totalPending: 1 } } } : undefined);

  it('bảo dưỡng ngay mở lệnh với lý do', async () => {
    const calls = stubApi((r) => flagged(r) ?? h()(r));
    renderApp('/hop-thu/MAINTENANCE_FLAG~V-1');
    const user = userEvent.setup();
    expect(await screen.findByText(/đến hạn bảo dưỡng định kỳ/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Lý do/), 'Đủ km bảo dưỡng');
    await user.click(screen.getByRole('button', { name: 'Lưu quyết định' }));
    expect(await screen.findByText(/Đã mở lệnh bảo dưỡng. Xe ngưng nhận đơn mới./)).toBeInTheDocument();
    expect(screen.getByText(/Người quyết định: Phạm Long/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST' && c.path === '/maintenance-orders')?.body).toEqual({ vehicleId: 'V-1', reason: 'Đủ km bảo dưỡng' });
  });

  it('hẹn ngày gửi ngày hẹn và lý do', async () => {
    const calls = stubApi((r) => flagged(r) ?? h((x) => (x.path === '/vehicles/V-1/maintenance-deferral' ? { body: {} } : undefined))(r));
    renderApp('/hop-thu/MAINTENANCE_FLAG~V-1');
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText('Quyết định'), 'LATER');
    await user.type(screen.getByLabelText(/^Lý do/), 'Xe còn đơn thuê tuần này');
    await user.click(screen.getByRole('button', { name: 'Lưu quyết định' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/maintenance-deferral'))?.headers.get('If-Match')).toBe('"v1"'));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/maintenance-deferral'))?.body).toMatchObject({ reason: 'Xe còn đơn thuê tuần này', deferUntil: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }));
  });
});

describe('QT-22 Tiếp tục thu và lịch sử nhắc', () => {
  it('ghi một lần nhắc kèm ghi chú và hiện lịch sử', async () => {
    const dep = { id: 'DEP-1', rentalOrderId: 'DT-1', status: 'DEBT', amount: 5000000, deductedAmount: 5000000, holdbackAmount: 0, holdbackUntil: null, debtAmount: 300000, debtSince: '2026-11-01T08:00:00+07:00', overdueDebt: true, version: 1, deductions: [],
      reminders: [{ at: '2026-11-20T08:00:00+07:00', by: 'NV-0001', byName: 'Phạm Long', note: 'Đã gọi điện' }] };
    const calls = stubApi(withInbox('OVERDUE_DEBT', 'DEP-1', 'Deposit', (r) => {
      if (r.path === '/deposits/DEP-1') return { body: dep, headers: { ETag: '"d1"' } };
      if (r.path === '/deposits/DEP-1/reminders') return { body: {} };
      return undefined;
    }));
    renderApp('/hop-thu/OVERDUE_DEBT~DEP-1');
    const user = userEvent.setup();
    expect(await screen.findByText(/Đã gọi điện/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Ghi chú lần nhắc'), 'Hẹn trả cuối tháng');
    await user.click(screen.getByRole('button', { name: 'Tiếp tục thu' }));
    expect(await screen.findByText(/Mục này sẽ hiện lại sau 7 ngày/)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/reminders'))?.body).toEqual({ note: 'Hẹn trả cuối tháng' });
    expect(calls.find((c) => c.path.endsWith('/reminders'))?.headers.get('If-Match')).toBe('"d1"');
  });
});

describe('Xem ảnh bằng chứng', () => {
  it('xin URL ký sẵn mỗi lần mở ảnh khiếu nại', async () => {
    const incident = { id: 'SC-1', status: 'DISPUTED', version: 3, type: 'DAMAGE', typeLabel: 'Hư hỏng', allowedActions: ['resolve'], decision: { action: 'x', deductionAmount: 1 },
      disputes: [{ id: 'KN-1', reason: 'Vết trầy có từ trước', photoFileIds: ['F1', 'F2'], status: 'OPEN', createdAt: '2026-12-06T09:00:00+07:00' }] };
    const calls = stubApi(withInbox('DISPUTE', 'SC-1', 'Incident', (r) => {
      if (r.path === '/incidents/SC-1') return { body: incident };
      if (r.path === '/files/F2') return { body: { downloadUrl: 'https://files.example/f2.png', expiresAt: '2099-01-01T00:00:00Z' } };
      return undefined;
    }));
    renderApp('/hop-thu/DISPUTE~SC-1');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Ảnh khiếu nại 2' }));
    expect(await screen.findByRole('img', { name: 'Ảnh khiếu nại 2' })).toHaveAttribute('src', 'https://files.example/f2.png');
    expect(calls.some((c) => c.path === '/files/F2')).toBe(true);
  });
});
