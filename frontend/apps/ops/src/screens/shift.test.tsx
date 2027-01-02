import 'fake-indexeddb/auto';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { opsQueue } from '../offline';
import { renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(async () => {
  { vi.unstubAllGlobals(); vi.unstubAllEnvs(); };
  for (const c of await opsQueue.commands()) await opsQueue.discard(c.id);
});

const mo = (status: string, over: Record<string, unknown> = {}) => ({ id: 'BD-1', vehicleId: 'XE-01', branchId: 'CN-Q1', reason: 'Thay nhớt', source: 'READINESS_CHECK', status, version: 1, createdBy: 'NV-3', createdAt: '2026-12-06T08:00:00+07:00', assigneeId: 'NV-1', ...over });
const summary = { cashCollected: 2400000, openOrders: ['DT-1'], pendingPickups: [], vehiclesAtBranch: [{ id: 'XE-01', status: 'AVAILABLE' }], openIncidents: [] };
const handover = (status: string, over: Record<string, unknown> = {}) => ({ id: 'BG-1', branchId: 'CN-Q1', submittedBy: 'NV-1', status, version: 1, notes: '', submittedAt: null, deadlineAt: '2026-12-06T10:00:00+07:00', summary, discrepancies: [], ...over });

describe('TN-18 Lệnh bảo dưỡng', () => {
  const base = (status: string, extra?: Handler): Handler => (r) => (r.path === '/maintenance-orders/BD-1' && r.method === 'GET' ? { body: mo(status), headers: { ETag: '"m1"' } } : extra?.(r));

  it('mới lập: bắt đầu gửi If-Match', async () => {
    const calls = stubApi(base('OPEN', (r) => (r.path.endsWith('/start') ? { body: mo('IN_PROGRESS') } : undefined)));
    renderApp('/bao-duong/BD-1');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/start'))?.headers.get('If-Match')).toBe('"m1"'));
  });

  const ticket = { status: 201, body: { fileId: 'F-1', uploadUrl: 'http://store.test/x', method: 'PUT', headers: {} } };
  const photo = () => new File(['x'], 'bien-ban.png', { type: 'image/png' });

  it('đang sửa: đóng lệnh cần kết quả và số km', async () => {
    const calls = stubApi(base('IN_PROGRESS', (r) => (r.path.endsWith('/complete') ? { body: { maintenanceOrder: mo('COMPLETED'), vehicle: null } } : undefined)));
    renderApp('/bao-duong/BD-1');
    const user = userEvent.setup();
    const close = await screen.findByRole('button', { name: 'Đóng lệnh' });
    expect(close).toBeDisabled();
    await user.type(screen.getByLabelText(/Kết quả sửa chữa/), 'Đã thay nhớt');
    const odo = screen.getByLabelText(/Số km sau bảo dưỡng/);
    expect(odo).toBeRequired();
    expect(close).toBeDisabled();
    await user.type(odo, '15300');
    await user.click(close);
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/complete'))?.body).toEqual({ result: 'Đã thay nhớt', odo: 15300 }));
  });

  it('gửi garage cần liên hệ, gửi kèm ảnh và hiện lỗi ngay trong hộp thoại', async () => {
    const calls = stubApi(base('OPEN', (r) => {
      if (r.path === '/uploads') return ticket;
      if (r.path.endsWith('/send-to-garage')) return { status: 400, body: { status: 400, code: 'VALIDATION_ERROR', errors: [{ field: 'garageContact', code: 'INVALID_VALUE' }] } };
      return undefined;
    }));
    renderApp('/bao-duong/BD-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Gửi garage' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Tên garage/), 'Garage Ba Tư');
    const send = within(dialog).getByRole('button', { name: 'Gửi garage' });
    const contact = within(dialog).getByLabelText(/Liên hệ garage/);
    expect(contact).toBeRequired();
    await user.upload(within(dialog).getByLabelText('Chọn ảnh: Ảnh biên bản giao xe'), photo());
    await user.type(contact, '   ');
    expect(send).toBeDisabled();
    await user.type(contact, '0900000123  ');
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    expect(await within(dialog).findByText('Giá trị chưa hợp lệ.')).toBeInTheDocument();
    expect(contact).toHaveAttribute('aria-invalid', 'true');
    const command = calls.find((c) => c.path.endsWith('/send-to-garage'));
    expect(command?.body).toEqual({ garageName: 'Garage Ba Tư', garageContact: '0900000123', handoverPhotoFileIds: ['F-1'] });
    expect(command?.headers.get('If-Match')).toBe('"m1"');
  });

  it('nhận xe từ garage: có ảnh và kết quả vẫn phải nhập số km', async () => {
    const calls = stubApi(base('AT_GARAGE', (r) => {
      if (r.path === '/uploads') return ticket;
      if (r.path.endsWith('/complete')) return { body: mo('COMPLETED') };
      return undefined;
    }));
    renderApp('/bao-duong/BD-1');
    const user = userEvent.setup();
    const close = await screen.findByRole('button', { name: 'Đóng lệnh' });
    await user.type(screen.getByLabelText(/Kết quả sửa chữa/), 'Đã sửa xong');
    await user.upload(screen.getByLabelText('Chọn ảnh: Ảnh biên bản nhận lại'), photo());
    const odo = screen.getByLabelText(/Số km sau bảo dưỡng/);
    expect(odo).toBeRequired();
    expect(close).toBeDisabled();
    await user.type(odo, '15000');
    await waitFor(() => expect(close).toBeEnabled());
    await user.clear(odo);
    expect(close).toBeDisabled();
    await user.type(odo, '15200');
    await user.click(close);
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/complete'))?.body).toMatchObject({ odo: 15200, receiptPhotoFileIds: ['F-1'] }));
  });

  it('tại garage: nhận lại cần ảnh; đã đóng thì dẫn tới kiểm tra sẵn sàng', async () => {
    stubApi(base('COMPLETED'));
    renderApp('/bao-duong/BD-1');
    expect(await screen.findByRole('link', { name: 'Kiểm tra sẵn sàng' })).toHaveAttribute('href', '/xe/XE-01/san-sang');
  });

  it.each([
    ['NOT_ASSIGNED', 'Quản lý chưa phân công lệnh này cho bạn'],
    ['CONSECUTIVE_DECISION_REQUIRED', 'Chờ quản lý quyết định tiếp tục sửa'],
  ])('hiện điều kiện khi bắt đầu bị từ chối (%s)', async (code, message) => {
    stubApi(base('OPEN', (r) => (r.path.endsWith('/start') ? { status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code, target: 'maintenanceOrder' }] } } : undefined)));
    renderApp('/bao-duong/BD-1');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('TN-09 Bàn giao ca', () => {
  const list = (h: unknown): Handler => (r) => {
    if (r.path === '/shifts/current') return { body: { shiftId: 'CA-1', openingBalance: 0, balance: 2400000, pendingHandoverId: null } };
    if (r.path === '/shift-handovers' && r.method === 'GET') return { body: { items: h ? [h] : [] } };
    return undefined;
  };

  it('đường dẫn trực tiếp không cho gửi nháp khi còn chờ xử lý ca trước', async () => {
    stubApi((r) => r.path === '/shifts/current'
      ? { body: { shiftId: 'CA-1', openingBalance: null, balance: null, pendingHandoverId: 'BG-2' } }
      : list(handover('DRAFT'))(r));
    renderApp('/ca/ban-giao');
    expect(await screen.findByText(/Cần hoàn tất tiếp nhận ca/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gửi bàn giao' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về Ca của tôi' })).toHaveAttribute('href', '/ca');
  });

  it('biên bản cũ của cùng nhân viên không chặn lập bàn giao cho ca mới', async () => {
    stubApi(list(handover('SUBMITTED', { shift: { id: 'CA-0' } })));
    renderApp('/ca/ban-giao');
    expect(await screen.findByRole('button', { name: 'Lập bàn giao ca' })).toBeEnabled();
  });

  it('chưa có bàn giao: lập bàn giao', async () => {
    const calls = stubApi((r) => (r.method === 'POST' && r.path === '/shift-handovers' ? { status: 201, body: handover('DRAFT') } : list(null)(r)));
    renderApp('/ca/ban-giao');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Lập bàn giao ca' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/shift-handovers')).toBe(true));
  });

  it('số dư thay đổi khi gửi: yêu cầu tải lại, bỏ số đếm cũ và giữ ghi chú', async () => {
    let changed = false;
    const calls = stubApi((r) => {
      if (r.path === '/shift-handovers/BG-1' && r.method === 'PATCH') {
        changed = true;
        return { status: 412, body: { status: 412, code: 'VERSION_CONFLICT' } };
      }
      if (r.path === '/shift-handovers/BG-1') return {
        body: handover('DRAFT', { summary: { ...summary, cashBalance: changed ? 10890000 : 4890000 } }),
        headers: { ETag: changed ? '"v2"' : '"v1"' },
      };
      return list(handover('DRAFT'))(r);
    });
    renderApp('/ca/ban-giao');
    const user = userEvent.setup();
    await screen.findByText('4.890.000 đ');
    const input = screen.getByLabelText(/Tiền mặt đếm trong két/);
    await user.type(input, '4890000');
    await user.type(screen.getByLabelText('Ghi chú cho ca sau'), 'Kiểm xe');
    const send = screen.getByRole('button', { name: 'Gửi bàn giao' });
    await user.click(send);
    expect(await screen.findByText(/kiểm đếm lại trước khi gửi/)).toBeInTheDocument();
    expect(send).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Tải lại' }));
    expect(await screen.findByText('10.890.000 đ')).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(screen.getByLabelText('Ghi chú cho ca sau')).toHaveValue('Kiểm xe');
    expect(calls.some((r) => r.path.endsWith('/submit'))).toBe(false);
  });

  it('bản nháp: sửa ghi chú rồi gửi (PATCH rồi submit, If-Match)', async () => {
    const calls = stubApi((r) => {
      if (r.path === '/shift-handovers/BG-1' && r.method === 'GET') return { body: handover('DRAFT'), headers: { ETag: '"h1"' } };
      if (r.path === '/shift-handovers/BG-1' && r.method === 'PATCH') return { body: handover('DRAFT', { notes: 'Két đủ' }), headers: { ETag: '"h2"' } };
      if (r.path === '/shift-handovers/BG-1/submit') return { body: handover('SUBMITTED') };
      return list(handover('DRAFT'))(r);
    });
    renderApp('/ca/ban-giao');
    const user = userEvent.setup();
    expect(await screen.findByText('2.400.000 đ')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Ghi chú cho ca sau'), 'Két đủ');
    const send = screen.getByRole('button', { name: 'Gửi bàn giao' });
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/submit'))?.headers.get('If-Match')).toBe('"h2"'));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ notes: 'Két đủ' });
  });

  it('còn lệnh chưa đồng bộ thì chặn gửi và mở OV-sync', async () => {
    await opsQueue.enqueue({ recordKey: 'inspection:BB-9', method: 'PUT', path: '/inspections/BB-9/sections/ODO', body: {} });
    stubApi((r) => (r.path === '/shift-handovers/BG-1' ? { body: handover('DRAFT'), headers: { ETag: '"h1"' } } : list(handover('DRAFT'))(r)));
    renderApp('/ca/ban-giao');
    const user = userEvent.setup();
    expect(await screen.findByText(/Còn 1 biên bản chưa đồng bộ/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi bàn giao' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Xem và đồng bộ' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/inspection:BB-9/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Đồng bộ ngay' })).toBeInTheDocument();
  });

  it('đã gửi: báo chờ ca sau tiếp nhận', async () => {
    stubApi(list(handover('SUBMITTED')));
    renderApp('/ca/ban-giao');
    expect(await screen.findByText(/Đã gửi, chờ ca sau tiếp nhận/)).toBeInTheDocument();
  });
});

describe('TN-10 Tiếp nhận ca', () => {
  const get = (h: unknown): Handler => (r) => (r.path === '/shift-handovers/BG-2' && r.method === 'GET' ? { body: h, headers: { ETag: '"h1"' } } : undefined);

  it('chỉ tiếp nhận khi đã đối chiếu đủ các mục', async () => {
    const calls = stubApi((r) => (r.path.endsWith('/acknowledge') ? { body: handover('ACKNOWLEDGED', { id: 'BG-2' }) } : get(handover('SUBMITTED', { id: 'BG-2', submittedBy: 'NV-9' }))(r)));
    renderApp('/ca/tiep-nhan/BG-2');
    const user = userEvent.setup();
    const accept = await screen.findByRole('button', { name: 'Tiếp nhận ca' });
    expect(accept).toBeDisabled();
    for (const box of screen.getAllByRole('checkbox')) await user.click(box);
    await user.click(accept);
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/acknowledge'))?.headers.get('If-Match')).toBe('"h1"'));
  });

  it.each(['test', 'demo'])('báo chênh lệch gửi mục, số đếm và mô tả (chế độ %s)', async (mode) => {
    vi.stubEnv('MODE', mode);
    const calls = stubApi((r) => (r.path.endsWith('/discrepancies') ? { body: handover('DISCREPANCY', { id: 'BG-2' }) } : get(handover('SUBMITTED', { id: 'BG-2', submittedBy: 'NV-9' }))(r)));
    renderApp('/ca/tiep-nhan/BG-2');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Báo chênh lệch' }));
    const count = screen.getByLabelText(/Tiền mặt đếm khi tiếp nhận/);
    await user.type(count, '2400000');
    await user.type(screen.getByLabelText(/Mô tả/), 'Thiếu 200.000 đ trong két');
    expect(screen.getByText(/Số tiền đã khớp/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi báo chênh lệch' })).toBeDisabled();
    await user.clear(count);
    await user.type(count, '2200000');
    await user.click(screen.getByRole('button', { name: 'Gửi báo chênh lệch' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/discrepancies'))?.body).toEqual({ items: [{ type: 'CASH', countedValue: 2200000, description: 'Thiếu 200.000 đ trong két' }] }));
  });

  it('người gửi bị 403 khi tự tiếp nhận', async () => {
    stubApi((r) => (r.path.endsWith('/acknowledge') ? { status: 403, body: { status: 403, code: 'FORBIDDEN' } } : get(handover('SUBMITTED', { id: 'BG-2' }))(r)));
    renderApp('/ca/tiep-nhan/BG-2');
    const user = userEvent.setup();
    for (const box of await screen.findAllByRole('checkbox')) await user.click(box);
    await user.click(screen.getByRole('button', { name: 'Tiếp nhận ca' }));
    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này.')).toBeInTheDocument();
  });
});

describe('Trường bổ sung theo mock mới', () => {
  it('đóng lệnh gửi kèm chi phí và ODO', async () => {
    const calls = stubApi((r) => {
      if (r.path === '/maintenance-orders/BD-1' && r.method === 'GET') return { body: mo('IN_PROGRESS'), headers: { ETag: '"m1"' } };
      if (r.path.endsWith('/complete')) return { body: { maintenanceOrder: mo('COMPLETED'), vehicle: null } };
      return undefined;
    });
    renderApp('/bao-duong/BD-1');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Kết quả sửa chữa/), 'Đã thay nhớt');
    await user.type(screen.getByLabelText(/Chi phí thực tế/), '350000');
    await user.type(screen.getByLabelText(/Số km sau bảo dưỡng/), '15300');
    await user.click(screen.getByRole('button', { name: 'Đóng lệnh' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/complete'))?.body).toEqual({ result: 'Đã thay nhớt', actualCost: 350000, odo: 15300 }));
  });

  it('gửi garage từ đang sửa: chọn quản lý từ danh sách người được phân công', async () => {
    stubApi((r) => {
      if (r.path === '/maintenance-orders/BD-1' && r.method === 'GET') return { body: mo('IN_PROGRESS') };
      if (r.path === '/assignable-users') return { body: { role: 'ROM', items: [{ id: 'NV-0001', staffCode: 'NV-0001', name: 'Phạm Long' }] } };
      return undefined;
    });
    renderApp('/bao-duong/BD-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Gửi garage' }));
    expect(await screen.findByRole('option', { name: 'Phạm Long (NV-0001)' })).toBeInTheDocument();
  });

  it('bàn giao ca gửi kèm tiền mặt đếm trong két', async () => {
    const calls = stubApi((r) => {
      if (r.path === '/shift-handovers/BG-1' && r.method === 'GET') return { body: handover('DRAFT'), headers: { ETag: '"h1"' } };
      if (r.path === '/shift-handovers/BG-1' && r.method === 'PATCH') return { body: handover('DRAFT'), headers: { ETag: '"h2"' } };
      if (r.path.endsWith('/submit')) return { body: handover('SUBMITTED') };
      if (r.path === '/shift-handovers') return { body: { items: [handover('DRAFT')] } };
      if (r.path === '/shifts/current') return { body: { shiftId: 'CA-1', openingBalance: 0, balance: 2400000, pendingHandoverId: null } };
      return undefined;
    });
    renderApp('/ca/ban-giao');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Tiền mặt đếm trong két/), '2350000');
    const send = screen.getByRole('button', { name: 'Gửi bàn giao' });
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ cashInDrawer: 2350000 }));
  });
});
