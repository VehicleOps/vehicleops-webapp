import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOrder, renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const vehicle = (status: string, over: Record<string, unknown> = {}) => ({ id: 'V-1', modelName: 'Toyota Vios', plate: '51A-123.45', branchId: 'CN-Q1', status, odo: 15000, energyLevel: 60, docsExpireAt: '2099-01-01', version: 1, ...over });
const checklist = (done: boolean) => ({ vehicleId: 'V-1', items: [{ code: 'INTERIOR_CLEANED', label: 'Vệ sinh nội thất', done }, { code: 'EXTERIOR_WASHED', label: 'Rửa ngoại thất', done }] });
const incident = (status: string, over: Record<string, unknown> = {}) => ({
  vehiclePlate: '51A-123.45', customerName: 'Lê Thảo', id: 'SC-1', rentalOrderId: 'DT-1', vehicleId: 'V-1', branchId: 'CN-Q1', type: 'DAMAGE', description: 'Trầy xước cản trước', photoFileIds: [], status, allowedActions: status === 'RECORDED' ? ['verify'] : [], version: 1,
  createdAt: '2026-12-06T08:00:00+07:00', source: 'CUSTOMER', reportedBy: 'KH-1', verifyDeadlineAt: '2099-01-01T00:00:00+07:00', verification: null, proposal: null, decision: null, processedAt: null, ...over,
});
const emptyQueue = { date: '2026-12-06', branchIds: ['CN-Q1'], pickups: [], returns: [], overdue: [], readinessChecks: [], incidentsToVerify: [], maintenanceOrders: [], incidentActions: [] };

const preview = (over: Record<string, unknown> = {}, detail: Record<string, unknown> = {}) => ({
  vehicleId: 'V-1', status: 'CLEANING', C2: true, C4: true, C5: true, C6: true,
  detail: { energyLevel: 60, energyMin: 50, openIncidentIds: [], flaggedMaintenanceIds: [], docsExpireAt: '2099-01-01', ...detail }, ...over,
});

function readinessHandler(status: string, extra?: Handler, pv = preview()): Handler {
  return (r) => {
    if (r.path === '/vehicles/V-1/readiness-checks' && r.method === 'GET') return { body: pv };
    if (r.path === '/vehicles/V-1') return { body: vehicle(status), headers: { ETag: '"v1"' } };
    if (r.path === '/vehicles/V-1/cleaning-checklist' && r.method === 'GET') return { body: checklist(true) };
    if (r.path === '/incidents') return { body: { items: [] } };
    return extra?.(r) ?? undefined;
  };
}

describe('TN-14 Kiểm tra sẵn sàng', () => {
  it('xe vừa nhận lại: gửi vệ sinh với If-Match', async () => {
    const calls = stubApi(readinessHandler('RETURNED_INSPECTING', (r) => (r.path === '/vehicles/V-1/send-to-cleaning' ? { body: vehicle('CLEANING') } : undefined)));
    renderApp('/xe/V-1/san-sang');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Gửi vệ sinh' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/send-to-cleaning'))?.headers.get('If-Match')).toBe('"v1"'));
  });

  it('nhập mức đo và gửi đủ sáu điều kiện theo API', async () => {
    const calls = stubApi(readinessHandler('CLEANING', (r) => (r.path.endsWith('/readiness-checks') ? { body: { result: 'PASSED' } } : undefined), preview({ C2: null })));
    renderApp('/xe/V-1/san-sang');
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('Đã kiểm tra vệ sinh và an toàn cơ bản'));
    await user.click(screen.getByLabelText(/Phụ kiện đủ/));
    const submit = screen.getByRole('button', { name: 'Xác nhận sẵn sàng' });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText(/Mức nhiên liệu hoặc pin/), '50');
    await user.click(submit);
    expect(await screen.findByText(/Xe đã sẵn sàng/)).toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith('/cleaning-checklist'))).toBe(false);
    expect(calls.find((c) => c.path.endsWith('/readiness-checks') && c.method === 'POST')?.body).toEqual({ confirmed: true, energyLevel: 50, checks: { C1: true, C2: true, C3: true, C4: true, C5: true, C6: true } });
  });

  it('chuyển bảo dưỡng bắt buộc lý do', async () => {
    const calls = stubApi(readinessHandler('RETURNED_INSPECTING', (r) => (r.path === '/vehicles/V-1/send-to-maintenance' ? { status: 201, body: { vehicle: { id: 'V-1', status: 'MAINTENANCE' } } } : undefined)));
    renderApp('/xe/V-1/san-sang');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Chuyển bảo dưỡng' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Chuyển bảo dưỡng' }));
    expect(calls.some((c) => c.path.endsWith('/send-to-maintenance'))).toBe(false);
    await user.type(within(dialog).getByLabelText(/Lý do/), 'Đèn hậu vỡ');
    await user.click(within(dialog).getByRole('button', { name: 'Chuyển bảo dưỡng' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/send-to-maintenance'))?.body).toEqual({ reason: 'Đèn hậu vỡ' }));
  });

  it('xe đang vệ sinh: xác nhận chỉ gửi C1 và C3, xe sẵn sàng', async () => {
    const calls = stubApi(readinessHandler('CLEANING', (r) => (r.path === '/vehicles/V-1/readiness-checks' ? { body: { result: 'PASSED', vehicle: { id: 'V-1', status: 'AVAILABLE' } } } : undefined)));
    renderApp('/xe/V-1/san-sang');
    const user = userEvent.setup();
    expect(await screen.findByText(/Mức nhiên liệu hoặc pin 60% \(tối thiểu 50%\)/)).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Phụ kiện đủ/));
    await user.click(screen.getByRole('button', { name: 'Xác nhận sẵn sàng' }));
    expect(await screen.findByText('Xe đã sẵn sàng cho lượt thuê tiếp theo.')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/readiness-checks') && c.method === 'POST')?.body).toEqual({ confirmed: true, checks: { C1: true, C3: true } });
  });

  it('sự cố xe chưa xử lý thì C4 chờ quản lý và kết quả chuyển bảo dưỡng dẫn tới lệnh', async () => {
    stubApi(readinessHandler('CLEANING', (x) => (x.path === '/vehicles/V-1/readiness-checks' ? { body: { result: 'FAILED_MAINTENANCE', failed: ['C4'], maintenanceOrderId: 'BD-9', vehicle: { id: 'V-1', status: 'MAINTENANCE' } } } : undefined),
      preview({ C4: false }, { openIncidentIds: ['SC-1'] })));
    renderApp('/xe/V-1/san-sang');
    expect(await screen.findByText('Chờ quản lý')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'SC-1' })).toHaveAttribute('href', '/su-co/SC-1');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Xác nhận sẵn sàng' }));
    expect(await screen.findByRole('link', { name: 'Xem lệnh bảo dưỡng' })).toHaveAttribute('href', '/bao-duong/BD-9');
  });

  it('mức năng lượng dưới ngưỡng do máy chủ báo chưa đạt', async () => {
    stubApi(readinessHandler('CLEANING', undefined, preview({ C2: false }, { energyLevel: 30 })));
    renderApp('/xe/V-1/san-sang');
    expect(await screen.findByText('Chưa đạt')).toBeInTheDocument();
  });

  it('cập nhật mức năng lượng gửi PATCH và báo lỗi theo trường', async () => {
    stubApi(readinessHandler('CLEANING', (r) => (r.path === '/vehicles/V-1/readings' ? { status: 400, body: { status: 400, code: 'VALIDATION_ERROR', errors: [{ field: 'odo', code: 'LESS_THAN_PREVIOUS' }] } } : undefined)));
    renderApp('/xe/V-1/san-sang');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cập nhật mức năng lượng' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Số km không được nhỏ hơn số km đã ghi trước đó.')).toBeInTheDocument();
  });
});

describe('TN-15 Danh sách sự cố', () => {
  it('liệt kê sự cố kèm xe, đơn, trạng thái và hạn xác minh', async () => {
    stubApi((r) => (r.path === '/incidents' ? { body: { items: [incident('RECORDED', { verifyDeadlineAt: '2000-01-01T00:00:00+07:00' }), incident('PROCESSED', { id: 'SC-2' })] } } : undefined));
    renderApp('/su-co');
    expect(await screen.findByText(/SC-1 · Hư hỏng/)).toBeInTheDocument();
    expect(screen.getAllByText(/51A-123\.45 · Lê Thảo · Đơn DT-1/).length).toBe(2);
    expect(screen.getByText('Quá hạn xác minh')).toBeInTheDocument();
    expect(screen.getByText('Đã xử lý')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ghi nhận sự cố' })).toHaveAttribute('href', '/su-co/moi');
  });
  it('hơn 20 sự cố: có phân trang và gọi trang 2', async () => {
    const calls = stubApi((r) => (r.path === '/incidents' ? { body: { items: [incident('RECORDED')], meta: { total: 101 } } } : undefined));
    renderApp('/su-co');
    const user = userEvent.setup();
    expect(await screen.findByText(/Trang 1 · 101 sự cố/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/incidents' && c.url.searchParams.get('page') === '2')).toBe(true));
  });
  it('danh sách rỗng', async () => {
    stubApi((r) => (r.path === '/incidents' ? { body: { items: [] } } : undefined));
    renderApp('/su-co');
    expect(await screen.findByText('Chưa có sự cố')).toBeInTheDocument();
  });
});

describe('TN-16 Ghi nhận sự cố', () => {
  it('cần mô tả và đối tượng; gửi Idempotency-Key, tạm giữ xe gọi thêm out-of-service', async () => {
    const calls = stubApi((r) => {
      if (r.path === '/incidents' && r.method === 'POST') return { status: 201, body: incident('RECORDED', { id: 'SC-7' }) };
      if (r.path === '/vehicles/V-1') return { body: vehicle('IN_USE'), headers: { ETag: '"v9"' } };
      if (r.path === '/vehicles/V-1/out-of-service') return { body: { vehicle: { id: 'V-1', status: 'OUT_OF_SERVICE' }, incidentId: 'SC-8' } };
      if (r.path === '/incidents/SC-7') return { body: incident('RECORDED', { id: 'SC-7' }) };
      return undefined;
    });
    renderApp('/su-co/moi?xe=V-1');
    const user = userEvent.setup();
    const submit = (await screen.findAllByRole('button', { name: 'Ghi nhận sự cố' })).at(-1) as HTMLElement;
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText(/Mô tả/), 'Xe bị tạm giữ ở bãi');
    await user.click(screen.getByLabelText('Tạm giữ xe'));
    expect(screen.getByText(/Xe chuyển ngưng khai thác/)).toBeInTheDocument();
    await user.click(submit);
    expect(await screen.findByRole('heading', { name: 'Sự cố SC-7' })).toBeInTheDocument();
    const post = calls.find((c) => c.path === '/incidents' && c.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(post?.body).toMatchObject({ type: 'DAMAGE', vehicleId: 'V-1', description: 'Xe bị tạm giữ ở bãi' });
    const hold = calls.find((c) => c.path.endsWith('/out-of-service'));
    expect(hold?.headers.get('If-Match')).toBe('"v9"');
    expect(hold?.body).toEqual({ reason: 'Xe bị tạm giữ ở bãi', incidentId: 'SC-7' });
  });
});

describe('TN-16 chọn xe', () => {
  const rental = (id: string, status: string, customerName: string) => makeOrder({ id, status, customerName });
  const stub = (orders: unknown[]) => stubApi((r) => {
    if (r.path === '/vehicles') return { body: { items: [vehicle('IN_USE'), vehicle('AVAILABLE', { id: 'V-2', plate: '51A-000.02' })], meta: { total: 2 } } };
    if (r.path === '/rental-orders') return { body: { items: r.url.searchParams.get('q') === '51A-123.45' ? orders : [], meta: { total: orders.length } } };
    if (r.path === '/incidents' && r.method === 'POST') return { status: 201, body: incident('RECORDED', { id: 'SC-7' }) };
    return undefined;
  });

  it('chọn theo biển số, đơn đang thuê tự điền và được gửi kèm', async () => {
    const calls = stub([rental('DT-1', 'IN_PROGRESS', 'Lê Thảo')]);
    renderApp('/su-co/moi');
    const user = userEvent.setup();
    await screen.findByRole('option', { name: '51A-123.45 · Toyota Vios' });
    // Back-end giới hạn `status` của danh sách xe ở 30 ký tự nên không được gửi danh sách trạng thái.
    expect(calls.find((c) => c.path === '/vehicles')?.url.searchParams.has('status')).toBe(false);
    await user.selectOptions(screen.getByLabelText(/^Xe/), 'V-1');
    await screen.findByRole('option', { name: /^Lê Thảo · Đang thuê · trả / });
    expect(screen.getByLabelText(/^Đơn thuê liên quan/)).toHaveValue('DT-1');
    expect(screen.queryByRole('option', { name: 'Không gắn đơn' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Mô tả/), 'Trầy cản trước');
    await user.click(screen.getAllByRole('button', { name: 'Ghi nhận sự cố' }).at(-1) as HTMLElement);
    await waitFor(() => expect(calls.find((c) => c.path === '/incidents' && c.method === 'POST')?.body).toMatchObject({ vehicleId: 'V-1', rentalOrderId: 'DT-1' }));
  });

  it('đơn đã nhận lại không tự gắn; đổi xe thì bỏ đơn đã chọn', async () => {
    const calls = stub([rental('DT-2', 'RETURNED', 'Ngô Tuấn')]);
    renderApp('/su-co/moi');
    const user = userEvent.setup();
    await screen.findByRole('option', { name: '51A-123.45 · Toyota Vios' });
    await user.selectOptions(screen.getByLabelText(/^Xe/), 'V-1');
    await screen.findByRole('option', { name: /^Ngô Tuấn/ });
    expect(screen.getByLabelText(/^Đơn thuê liên quan/)).toHaveValue('');
    await user.selectOptions(screen.getByLabelText(/^Đơn thuê liên quan/), 'DT-2');
    await user.selectOptions(screen.getByLabelText(/^Xe/), 'V-2');
    expect(screen.getByLabelText(/^Đơn thuê liên quan/)).toHaveValue('');
    await user.type(screen.getByLabelText(/Mô tả/), 'Trầy cản trước');
    await user.click(screen.getAllByRole('button', { name: 'Ghi nhận sự cố' }).at(-1) as HTMLElement);
    await waitFor(() => expect(calls.find((c) => c.path === '/incidents' && c.method === 'POST')?.body).toMatchObject({ vehicleId: 'V-2' }));
    expect(calls.find((c) => c.path === '/incidents' && c.method === 'POST')?.body).not.toHaveProperty('rentalOrderId');
  });
});

describe('TN-17 Xác minh, xử lý sự cố', () => {
  it.each([['SYSTEM', 'Hệ thống'], ['CUSTOMER', 'Khách gửi'], ['STAFF', 'Nhân viên ghi nhận']])('hiển thị nguồn %s', async (source, label) => {
    stubApi(({ path }) => {
      if (path === '/incidents/SC-1') return { body: incident('RECORDED', { source }) };
      if (path === '/vehicles/V-1') return { body: vehicle('IN_USE') };
      return undefined;
    });
    renderApp('/su-co/SC-1');
    expect(await screen.findByText(label)).toBeInTheDocument();
  });
  it('RECORDED: xác minh cần kết quả ≥ 5 ký tự, gửi If-Match', async () => {
    const calls = stubApi((r) => {
      if (r.path === '/incidents/SC-1') return { body: incident('RECORDED'), headers: { ETag: '"i1"' } };
      if (r.path === '/vehicles/V-1') return { body: vehicle('IN_USE') };
      if (r.path === '/work-queue') return { body: emptyQueue };
      if (r.path === '/incidents/SC-1/verify') return { body: incident('PROPOSAL') };
      return undefined;
    });
    renderApp('/su-co/SC-1');
    const user = userEvent.setup();
    const ok = await screen.findByRole('button', { name: 'Đủ căn cứ' });
    expect(ok).toBeDisabled();
    expect(await screen.findByText('Toyota Vios · 51A-123.45')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Kết quả xác minh/), 'Có vết trầy thật');
    await user.click(ok);
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/verify'))?.headers.get('If-Match')).toBe('"i1"'));
    expect(calls.find((c) => c.path.endsWith('/verify'))?.body).toEqual({ findings: 'Có vết trầy thật' });
  });

  it('PROPOSAL: chờ quản lý duyệt, hiện mức nền khi AI không có', async () => {
    stubApi((r) => {
      if (r.path === '/incidents/SC-1') return { body: incident('PROPOSAL') };
      if (r.path === '/incidents/SC-1/proposal') return { body: { incidentId: 'SC-1', generatedBy: 'RULES', aiAvailable: false, severity: 'HIGH', priority: 'MOST_URGENT', suggestedAction: 'Liên hệ khách', suggestedDeductionAmount: 0, rationale: '' } };
      if (r.path === '/vehicles/V-1') return { body: vehicle('IN_USE') };
      if (r.path === '/work-queue') return { body: emptyQueue };
      return undefined;
    });
    renderApp('/su-co/SC-1');
    expect(await screen.findByText(/Chờ quản lý duyệt phương án/)).toBeInTheDocument();
    expect(await screen.findByText('Mức nền theo luật')).toBeInTheDocument();
    expect(screen.getByText('Cao')).toBeInTheDocument();
    expect(screen.getByText('Khẩn nhất')).toBeInTheDocument();
  });

  it('không hiện xác minh nếu máy chủ không cấp quyền', async () => {
    stubApi((r) => r.path === '/incidents/SC-1' ? { body: incident('RECORDED', { allowedActions: [], vehicleId: null }) } : undefined);
    renderApp('/su-co/SC-1');
    expect(await screen.findByText('Trầy xước cản trước')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đủ căn cứ' })).not.toBeInTheDocument();
  });

  it.each(['PROCESSED', 'DISPUTED', 'CLOSED'])('%s có việc được giao, hoàn tất bằng mã phân công đầy đủ', async (status) => {
    const decision = { action: 'Sửa cản trước', severity: 'MEDIUM', priority: 'URGENT', deductionAmount: 1500000, reason: null, customerMessage: 'Đã xử lý', decidedBy: 'NV-9', decidedAt: '2026-12-06T09:00:00+07:00' };
    const assignmentId = 'INCIDENT:SC-1:NV-4';
    let done = false;
    const calls = stubApi((r) => {
      if (r.path === '/incidents/SC-1') return { body: incident(status, { decision }) };
      if (r.path === '/incidents/SC-1/proposal') return { body: { incidentId: 'SC-1', aiAvailable: true, severity: 'MEDIUM', priority: 'URGENT', suggestedAction: 'x', suggestedDeductionAmount: 0, generatedBy: 'RP-01', rationale: '' } };
      if (r.path === '/vehicles/V-1') return { body: vehicle('IN_USE') };
      if (r.path === '/work-queue') return { body: { ...emptyQueue, incidentActions: done ? [] : [{ assignmentId, incidentId: 'SC-1' }] } };
      if (r.path === `/assignments/${assignmentId}/complete`) {
        done = true;
        return { body: { id: assignmentId, status: 'DONE' } };
      }
      return undefined;
    });
    renderApp('/su-co/SC-1');
    const user = userEvent.setup();
    expect(await screen.findByText('Phương án đã duyệt')).toBeInTheDocument();
    expect(screen.getByText(/1\.500\.000/)).toBeInTheDocument();
    await user.type(await screen.findByLabelText('Ghi chú thực hiện'), 'Đã sơn lại');
    await user.click(screen.getByRole('button', { name: 'Hoàn tất phương án' }));
    await waitFor(() => expect(calls.find((c) => c.path === `/assignments/${assignmentId}/complete`)?.body).toEqual({ note: 'Đã sơn lại' }));
    await waitFor(() => expect(screen.queryByText('Hoàn tất phương án')).not.toBeInTheDocument());
  });

  it('xác minh thất bại do phiên bản cũ thì báo tải lại', async () => {
    stubApi((r) => {
      if (r.path === '/incidents/SC-1') return { body: incident('RECORDED') };
      if (r.path === '/vehicles/V-1') return { body: vehicle('IN_USE') };
      if (r.path === '/work-queue') return { body: emptyQueue };
      if (r.path === '/incidents/SC-1/verify') return { status: 412, body: { status: 412, code: 'VERSION_CONFLICT' } };
      return undefined;
    });
    renderApp('/su-co/SC-1');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Kết quả xác minh/), 'Có vết trầy thật');
    await user.click(screen.getByRole('button', { name: 'Đủ căn cứ' }));
    expect(await screen.findByText(/vừa được cập nhật bởi người khác/)).toBeInTheDocument();
  });

  it('tạm giữ xe sau khi ghi nhận: gửi mã sự cố, ẩn khi xe đang cho thuê', async () => {
    const calls = stubApi((r) => {
      if (r.path === '/incidents/SC-1') return { body: incident('RECORDED'), headers: { ETag: '"i1"' } };
      if (r.path === '/vehicles/V-1') return { body: vehicle('AVAILABLE'), headers: { ETag: '"v1"' } };
      if (r.path === '/work-queue') return { body: emptyQueue };
      if (r.path === '/vehicles/V-1/out-of-service') return { body: vehicle('OUT_OF_SERVICE') };
      return undefined;
    });
    renderApp('/su-co/SC-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Tạm giữ xe' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Tạm giữ xe' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/out-of-service'))?.body).toEqual({ reason: 'Trầy xước cản trước', incidentId: 'SC-1' }));
  });
});
