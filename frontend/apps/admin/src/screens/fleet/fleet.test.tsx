import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from '../../test-utils';
import type { Handler } from '../../test-utils';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const future = (days: number) => new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10);
const veh = (over: Record<string, unknown> = {}) => ({
  id: 'XE-01', plate: '51A-123.45', modelId: 'VIOS', modelName: 'Toyota Vios', branchId: 'CN-Q1', status: 'AVAILABLE', odo: 12000, energyLevel: 80,
  docsExpireAt: future(400), documents: [{ type: 'REGISTRATION', number: 'DK-1', expiresAt: future(400) }], statusReason: null, maintenanceDue: false, version: 1, ...over,
});
const base = (extra?: Handler): Handler => (r) => {
  if (r.path === '/policy-parameters') return { body: [{ key: 'N', value: 30, unit: 'ngay' }] };
  return extra?.(r);
};

it('QT-21 chỉ gửi giá mẫu được sửa và lấy đủ các nhóm giá đang áp dụng', async () => {
  const models = ['A', 'B'].map((id) => ({ id, brand: 'Hãng', modelName: id, modelYear: 2026 }));
  const calls = stubApi(base((r) => {
    if (r.path === '/vehicle-models') return { body: { items: models } };
    if (r.path === '/price-lists' && r.method === 'GET') return { body: { items: models.map(({ id }) => ({
      id, status: 'CURRENT', effectiveFrom: '2026-01-01', version: 1,
      items: [{ vehicleModelId: id, dailyRate: 500000, hourlyRate: 100000, depositAmount: 1000000 }],
    })) } };
    if (r.path === '/price-lists') return { status: 201, body: {} };
    return undefined;
  }));
  renderApp('/doi-xe/bang-gia');
  const user = userEvent.setup();
  await screen.findByText(/Hãng B/);
  await user.click(screen.getByRole('button', { name: 'Đặt giá mới' }));
  const scope = within(screen.getByRole('dialog'));
  const rate = scope.getByLabelText(/Giá một giờ, Hãng B/);
  await user.clear(rate);
  expect(scope.getByRole('button', { name: 'Đặt giá mới' })).toBeDisabled();
  await user.type(rate, '120000');
  await user.click(scope.getByRole('button', { name: 'Đặt giá mới' }));
  await waitFor(() => expect(calls.find((c) => c.path === '/price-lists' && c.method === 'POST')?.body)
    .toMatchObject({ items: [{ vehicleModelId: 'B', dailyRate: 500000, hourlyRate: 120000, depositAmount: 1000000 }] }));
});

describe('QT-10 Phương tiện', () => {
  it('hiển thị giấy tờ thật và gửi đăng ký xe không thời hạn', async () => {
    const calls = stubApi(base((r) => {
      if (r.path === '/vehicles/XE-01') return { body: veh({ vin: '12345678901234567', documents: [
        { id: 'd1', docType: 'TECHNICAL_INSPECTION', docNumber: 'DK123', validUntil: future(100) },
      ] }) };
      if (r.path === '/vehicles/XE-01/timeline') return { body: { items: [] } };
      if (r.path.endsWith('/documents')) return { status: 201, body: {} };
      return undefined;
    }));
    renderApp('/doi-xe/phuong-tien/XE-01');
    const user = userEvent.setup();
    expect(await screen.findByText('Đăng kiểm')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cập nhật giấy tờ' }));
    await user.type(screen.getByLabelText(/Số giấy tờ/), 'A123');
    await user.click(screen.getByRole('button', { name: 'Lưu giấy tờ' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/documents'))?.body).toEqual({ docType: 'REGISTRATION', docNumber: 'A123' }));
    expect(calls.some((c) => c.path.endsWith('/timeline'))).toBe(true);
    expect(await screen.findByText('Chưa có sự kiện.')).toBeInTheDocument();
  });

  it('bảng nhắc giấy tờ sắp hết hạn bằng badge cảnh báo và thêm xe gửi đủ trường', async () => {
    const calls = stubApi(base((r) => {
      if (r.path === '/vehicles' && r.method === 'GET') return { body: { items: [veh(), veh({ id: 'XE-02', plate: '59X-999.99', docsExpireAt: future(10) })], meta: { total: 2 } } };
      if (r.path === '/vehicle-models') return { body: { items: [{ id: 'VIOS', name: 'Toyota Vios', type: 'O_TO', seats: 5, fuel: 'XANG', transmission: 'AT', dailyRate: 800000, depositAmount: 5000000, version: 1 }] } };
      if (r.path === '/vehicles' && r.method === 'POST') return { status: 201, body: veh({ id: 'XE-03' }) };
      return undefined;
    }));
    renderApp('/doi-xe/phuong-tien');
    const user = userEvent.setup();
    expect(await screen.findByText('51A-123.45')).toBeInTheDocument();
    expect(await screen.findByText(/Sắp hết hạn/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thêm phương tiện' }));
    const drawer = await screen.findByRole('dialog', { name: 'Thêm phương tiện' }).catch(() => null);
    const scope = drawer ?? document.body;
    await user.selectOptions(await within(scope).findByLabelText(/Mẫu xe/), 'VIOS');
    await user.selectOptions(within(scope).getByLabelText(/Chi nhánh/), 'CN-Q1');
    await user.type(within(scope).getByLabelText(/Biển số/), '51a-777.77');
    await user.click(within(scope).getAllByRole('button', { name: 'Thêm phương tiện' }).at(-1)!);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/vehicles')?.body).toEqual({ modelId: 'VIOS', branchId: 'CN-Q1', plate: '51A-777.77', odo: 0 }));
  });

  it('xe chưa đưa vào khai thác: nút Đưa vào khai thác gửi If-Match; giấy tờ thiếu hiện điều kiện bằng tiếng Việt', async () => {
    const calls = stubApi(base((r) => {
      if (r.path === '/vehicles/XE-09') return { body: veh({ id: 'XE-09', status: 'OUT_OF_SERVICE', statusReason: 'NOT_ACTIVATED', docsExpireAt: null, documents: [] }), headers: { ETag: '"v1"' } };
      if (r.path === '/vehicles/XE-09/timeline') return { body: { items: [{ at: '2026-12-06T08:00:00+07:00', entityType: 'Vehicle', entityId: 'XE-09', transition: 'V00', from: null, to: 'OUT_OF_SERVICE', actor: 'NV-0001' }] } };
      if (r.path === '/vehicles/XE-09/activate') return { status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code: 'VEHICLE_DOCUMENTS_INVALID', target: 'documents' }] } };
      return undefined;
    }));
    renderApp('/doi-xe/phuong-tien/XE-09');
    const user = userEvent.setup();
    expect(await screen.findByText('Xe chưa được đưa vào khai thác.')).toBeInTheDocument();
    expect(await screen.findByText(/Xe ở trạng thái "Ngưng khai thác"/)).toBeInTheDocument();
    expect(screen.queryByText('V00')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đưa vào khai thác' }));
    expect(await screen.findByText('Giấy tờ xe chưa còn hiệu lực')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/activate'))?.headers.get('If-Match')).toBe('"v1"');
  });

  it('xe mất không thu hồi được chỉ còn thao tác thanh lý', async () => {
    stubApi(base((r) => r.path === '/vehicles/XE-09'
      ? { body: veh({ id: 'XE-09', status: 'OUT_OF_SERVICE', vin: '123', unrecoverable: true }), headers: { ETag: '"v2"' } }
      : r.path === '/vehicles/XE-09/timeline' ? { body: { items: [] } } : undefined));
    renderApp('/doi-xe/phuong-tien/XE-09');
    expect(await screen.findByRole('button', { name: 'Thanh lý' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Khôi phục|Đưa vào khai thác/ })).toBeNull();
  });

  it('D-63: nút theo allowedActions của máy chủ, kể cả xe chưa kích hoạt và xe chờ thu hồi', async () => {
    const show = async (actions: string[], over: Record<string, unknown> = {}) => {
      stubApi(base((r) => r.path === '/vehicles/XE-07' ? { body: veh({ id: 'XE-07', status: 'OUT_OF_SERVICE', vin: '123', allowedActions: actions, ...over }), headers: { ETag: '"v2"' } }
        : r.path === '/vehicles/XE-07/timeline' ? { body: { items: [] } } : undefined));
      renderApp('/doi-xe/phuong-tien/XE-07');
      await screen.findByText(/51A-123\.45/);
    };
    await show(['activate', 'retire']);
    expect(await screen.findByRole('button', { name: 'Đưa vào khai thác' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Khôi phục' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Thanh lý' })).toBeEnabled();
  });

  it('D-63: xe đã thu hồi cho đơn đang mở chỉ còn thao tác máy chủ cho phép', async () => {
    stubApi(base((r) => r.path === '/vehicles/XE-08' ? { body: veh({ id: 'XE-08', status: 'OUT_OF_SERVICE', vin: '123', allowedActions: ['recover', 'retire'] }), headers: { ETag: '"v2"' } }
      : r.path === '/vehicles/XE-08/timeline' ? { body: { items: [] } } : undefined));
    renderApp('/doi-xe/phuong-tien/XE-08');
    expect(await screen.findByRole('button', { name: 'Xác nhận thu hồi' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Khôi phục|Đưa vào khai thác/ })).toBeNull();
  });

  it('thanh lý qua hộp thoại danger, bắt buộc lý do', async () => {
    const calls = stubApi(base((r) => {
      if (r.path === '/vehicles/XE-09') return { body: veh({ id: 'XE-09', status: 'OUT_OF_SERVICE', statusReason: 'Hỏng nặng' }), headers: { ETag: '"v2"' } };
      if (r.path === '/vehicles/XE-09/timeline') return { body: { items: [] } };
      if (r.path === '/vehicles/XE-09/retire') return { body: veh({ status: 'RETIRED' }) };
      return undefined;
    }));
    renderApp('/doi-xe/phuong-tien/XE-09');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Thanh lý' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Thanh lý' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Lý do thanh lý/), 'Hỏng không sửa được');
    await user.click(confirm);
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/retire'))?.body).toEqual({ reason: 'Hỏng không sửa được' }));
  });
});

describe('QT-20, QT-21 Mẫu xe và bảng giá', () => {
  const model = { id: 'VIOS', name: 'Toyota Vios', type: 'O_TO', seats: 5, fuel: 'XANG', transmission: 'AT', dailyRate: 800000, depositAmount: 5000000, version: 1 };

  it('tạo mẫu xe gửi giá và cọc; sửa gửi If-Match và không gửi giá', async () => {
    const calls = stubApi(base((r) => {
      if (r.path === '/vehicle-models' && r.method === 'GET') return { body: { items: [model] } };
      if (r.path === '/vehicle-models' && r.method === 'POST') return { status: 201, body: model };
      if (r.path === '/vehicle-models/VIOS') return { body: model, headers: { ETag: '"m1"' } };
      return undefined;
    }));
    renderApp('/doi-xe/mau-xe');
    const user = userEvent.setup();
    expect(await screen.findByText('800.000 đ')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sửa' }));
    await user.clear(await screen.findByLabelText(/Tên mẫu xe/));
    await user.type(screen.getByLabelText(/Tên mẫu xe/), 'Toyota Vios G');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.headers.get('If-Match')).toBe('"m1"'));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Toyota Vios G', type: 'O_TO', seats: 5, fuel: 'XANG', transmission: 'AT' });
  });

  it('đặt giá mới chặn ngày hiệu lực ở quá khứ rồi gửi bảng giá', async () => {
    const calls = stubApi(base((r) => {
      if (r.path === '/vehicle-models') return { body: { items: [model] } };
      if (r.path === '/price-lists' && r.method === 'GET') return { body: { items: [{ id: 'BG-1', status: 'CURRENT', effectiveFrom: '2026-01-01', version: 1, items: [{ vehicleModelId: 'VIOS', dailyRate: 800000, depositAmount: 5000000 }] }] } };
      if (r.path === '/price-lists' && r.method === 'POST') return { status: 201, body: {} };
      return undefined;
    }));
    renderApp('/doi-xe/bang-gia');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Đặt giá mới' }));
    const date = await screen.findByLabelText(/Hiệu lực từ/);
    await user.clear(date);
    await user.type(date, '2020-01-01');
    expect(await screen.findByText('Ngày hiệu lực không được ở quá khứ.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Đặt giá mới' }).at(-1)).toBeDisabled();
    await user.clear(date);
    await user.type(date, future(5));
    await user.clear(screen.getByLabelText(/Giá một ngày, Toyota Vios/));
    await user.type(screen.getByLabelText(/Giá một ngày, Toyota Vios/), '850000');
    await user.click(screen.getAllByRole('button', { name: 'Đặt giá mới' }).at(-1)!);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/price-lists')?.body).toEqual({ effectiveFrom: future(5), items: [{ vehicleModelId: 'VIOS', dailyRate: 850000, depositAmount: 5000000 }] }));
  });
});

describe('QT-09 Lệnh bảo dưỡng', () => {
  const mo = { id: 'LBD-1', scheduledStartAt: '2026-12-08T17:00:00.000Z', vehicleId: 'XE-01', branchId: 'CN-Q1', reason: 'Thay nhớt', source: 'SCHEDULED', status: 'OPEN', version: 1, createdAt: '2026-12-06T08:00:00+07:00', consecutive: 1, assigneeId: null };
  const h = (extra?: Handler): Handler => base((r) => {
    if (r.path === '/maintenance-orders' && r.method === 'GET') return { body: { items: [mo], meta: { total: 1 } } };
    if (r.path === '/maintenance-orders/LBD-1' && r.method === 'GET') return { body: mo, headers: { ETag: '"o1"' } };
    if (r.path === '/vehicles') return { body: { items: [veh()], meta: { total: 1 } } };
    if (r.path === '/assignable-users') return { body: { items: [{ id: 'NV-5', staffCode: 'NV-0005', name: 'Mai Anh' }] } };
    return extra?.(r);
  });

  it('phân công gửi mã người thực hiện kèm If-Match', async () => {
    const calls = stubApi(h((r) => (r.path.endsWith('/assign') ? { body: mo } : undefined)));
    renderApp('/doi-xe/bao-duong');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Phân công' }));
    await user.selectOptions(await screen.findByLabelText(/Người thực hiện/), 'NV-5');
    await user.click(screen.getAllByRole('button', { name: 'Phân công' }).at(-1)!);
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/assign'))?.body).toEqual({ assigneeId: 'NV-5' }));
    expect(calls.find((c) => c.path.endsWith('/assign'))?.headers.get('If-Match')).toBe('"o1"');
  });

  it('hủy lệnh qua hộp thoại danger, bắt buộc lý do', async () => {
    const calls = stubApi(h((r) => (r.path.endsWith('/cancel') ? { body: { maintenanceOrder: mo } } : undefined)));
    renderApp('/doi-xe/bao-duong');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Hủy lệnh' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Hủy lệnh' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Lý do hủy/), 'Lập nhầm');
    await user.click(within(dialog).getByRole('button', { name: 'Hủy lệnh' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/cancel'))?.body).toEqual({ reason: 'Lập nhầm', retire: false }));
  });

  it.each([
    [409, 'SCHEDULE_CONFLICT', 'Xe có lịch khác trong khoảng bảo dưỡng. Hãy chọn ngày khác.'],
    [400, 'INVALID_VALUE', 'Chọn ngày từ hôm nay đến 30 ngày tới.'],
  ] as const)('lập lệnh hiện lỗi %i ở ngày dự kiến', async (status, code, message) => {
    stubApi(h((r) => r.path === '/maintenance-orders' && r.method === 'POST'
      ? { status, body: { status, code: status === 409 ? code : 'VALIDATION_ERROR', errors: [{ code, field: 'scheduledStartAt' }] } } : undefined));
    renderApp('/doi-xe/bao-duong');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Lập lệnh định kỳ' }));
    await user.selectOptions(await screen.findByLabelText(/^Xe/), 'XE-01');
    await user.type(screen.getByLabelText(/Nội dung bảo dưỡng/), 'Thay nhớt định kỳ');
    const date = screen.getByLabelText('Ngày dự kiến');
    await user.type(date, future(3));
    await user.click(screen.getByRole('button', { name: 'Lập lệnh' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(date).toHaveAttribute('aria-invalid', 'true');
    await user.clear(date);
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  it('hiện đúng ngày Việt Nam và báo xe có lệnh đang mở khi hẹn', async () => {
    const calls = stubApi(h((r) => r.path === '/maintenance-orders' && r.method === 'POST'
      ? { status: 409, body: { status: 409, code: 'MAINTENANCE_ALREADY_OPEN' } } : undefined));
    renderApp('/doi-xe/bao-duong');
    const user = userEvent.setup();
    expect(await screen.findByText('Dự kiến 09/12/2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lập lệnh định kỳ' }));
    await user.selectOptions(await screen.findByLabelText(/^Xe/), 'XE-01');
    await user.type(screen.getByLabelText(/Nội dung bảo dưỡng/), 'Thay nhớt định kỳ');
    const scheduledStartAt = future(4);
    await user.type(screen.getByLabelText('Ngày dự kiến'), scheduledStartAt);
    await user.click(screen.getByRole('button', { name: 'Lập lệnh' }));
    expect(await screen.findByText('Xe đã có lệnh bảo dưỡng đang mở.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST' && c.path === '/maintenance-orders')?.body).toEqual({ vehicleId: 'XE-01', reason: 'Thay nhớt định kỳ', scheduledStartAt });
  });

  it('lập lệnh định kỳ chọn xe sẵn sàng', async () => {
    const calls = stubApi(h((r) => (r.path === '/maintenance-orders' && r.method === 'POST' ? { status: 201, body: mo } : undefined)));
    renderApp('/doi-xe/bao-duong');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Lập lệnh định kỳ' }));
    await user.selectOptions(await screen.findByLabelText(/^Xe/), 'XE-01');
    await user.type(screen.getByLabelText(/Nội dung bảo dưỡng/), 'Thay nhớt định kỳ');
    await user.click(screen.getByRole('button', { name: 'Lập lệnh' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/maintenance-orders')?.body).toEqual({ vehicleId: 'XE-01', reason: 'Thay nhớt định kỳ' }));
  });
});

describe('QT-11 Lịch phân bổ', () => {
  it('API thật: lịch xe và ca đúng chi nhánh, chia ngày theo giờ Việt Nam, không gọi dự báo', async () => {
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    const calls = stubApi((r) => {
      if (r.path === '/vehicles/schedule') return { body: { items: [{
        vehicle: { id: 'XE-1', plate: '51A-123.45', modelName: 'Toyota Vios', status: 'AVAILABLE' },
        bookings: [{ orderId: 'DT-8', from: `${date}T00:00:00+07:00`, returnAt: `${date}T01:00:00+07:00`, to: `${date}T02:00:00+07:00`, status: 'CONFIRMED' }],
        maintenance: [{ id: 'BD-1', from: `${date}T03:00:00+07:00`, to: `${date}T05:00:00+07:00`, status: 'OPEN' }],
      }] } };
      if (r.path === '/shifts') return { body: { items: [{ id: 'CA-1', branchId: 'CN-Q1', staffIds: ['NV-5'], date, startTime: '06:00', endTime: '15:00' }] } };
      if (r.path === '/assignable-users') return { body: { items: [{ id: 'NV-5', staffCode: 'NV-0005', name: 'Mai Anh' }] } };
      return undefined;
    });
    renderApp('/doi-xe/lich?branch=CN-KHAC');
    expect(await screen.findByText('Mai Anh')).toBeInTheDocument();
    expect(screen.getByText(/Chưa có dữ liệu dự báo/)).toBeInTheDocument();
    expect(calls.find((r) => r.path === '/assignable-users')?.url.searchParams.get('branchId')).toBe('CN-Q1');
    expect(calls.some((r) => r.url.searchParams.get('branchId') === 'CN-KHAC')).toBe(false);
    expect(calls.find((r) => r.path === '/vehicles/schedule')?.url.searchParams.get('branchId')).toBe('CN-Q1');
    expect(calls.some((r) => r.path === '/demand-forecasts')).toBe(false);
    const booking = await screen.findByRole('button', { name: 'DT-8' });
    expect(booking.closest('td')).toHaveTextContent('Bảo dưỡng');
    await userEvent.click(booking);
    expect(await screen.findByText('Đệm đến')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đổi xe hoặc hủy' })).toHaveAttribute('href', '/don/DT-8/doi-xe');
  });

  it('ẩn lối đổi xe với đơn đang thuê, thêm người vào ca tạo ca mới', async () => {
    vi.stubEnv('MODE', 'demo');
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    const calls = stubApi(base((r) => {
      if (r.path === '/vehicles/schedule') return { body: { items: [{ vehicle: { id: 'XE-01', plate: '51A-123.45', modelName: 'Toyota Vios', status: 'IN_USE' }, bookings: [{ orderId: 'DT-7', from: `${day}T01:00:00Z`, to: `${day}T10:00:00Z`, status: 'IN_PROGRESS' }], maintenance: [] }] } };
      if (r.path === '/demand-forecasts') return { body: { items: [{ branchId: 'CN-Q1', date: day, expectedOrders: 4, level: 'NORMAL', source: 'AI', note: '' }] } };
      if (r.path === '/shifts' && r.method === 'GET') return { body: [] };
      if (r.path === '/shifts' && r.method === 'POST') return { status: 201, body: { id: 'CA-1' } };
      if (r.path === '/assignable-users') return { body: { items: [{ id: 'NV-5', staffCode: 'NV-0005', name: 'Mai Anh' }] } };
      return undefined;
    }));
    renderApp('/doi-xe/lich');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'DT-7' }));
    const pop = await screen.findByRole('dialog', { name: 'Đơn DT-7' });
    expect(within(pop).queryByRole('link', { name: 'Đổi xe hoặc hủy' })).not.toBeInTheDocument();
    await user.click(within(pop).getByRole('button', { name: 'Đóng' }));
    await user.click(screen.getByRole('button', { name: 'Thêm người vào ca' }));
    const staff = await screen.findByRole('dialog', { name: 'Thêm người vào ca' });
    await user.selectOptions(await within(staff).findByLabelText(/Nhân viên/), 'NV-5');
    await user.click(within(staff).getByRole('button', { name: 'Thêm' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/shifts')?.body).toMatchObject({ branchId: 'CN-Q1', startTime: '07:00', endTime: '15:00', staffIds: ['NV-5'] }));
  });
});
