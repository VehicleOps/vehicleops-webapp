import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const order = (over: Record<string, unknown> = {}) => ({
  id: 'DT-1', status: 'CONFIRMED', version: 1, customerId: 'KH-1', channel: 'ONLINE', createdAt: '2026-12-06T08:00:00+07:00', vehicleModelId: 'VIOS', vehicleId: 'V-1',
  pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1', pickupAt: '2099-12-10T08:00:00+07:00', returnAt: '2099-12-12T08:00:00+07:00', lateFee: 0,
  priceSnapshot: { dailyRate: 800000, days: 2, rentalAmount: 1600000, depositAmount: 5000000 },
  vehicle: { plate: '51A-123.45', modelName: 'Toyota Vios' }, deposit: { id: 'D', status: 'HELD', amount: 5000000, holdbackAmount: 0, debtAmount: 0, refundAmount: 0 },
  allowedActions: [], ...over,
});

describe('QT-03 Danh sách đơn thuê', () => {
  it('mở duyệt từ chi tiết đơn chưa chốt giá, chỉ gửi lý do từ chối', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: order({ status: 'PENDING_APPROVAL', rentalFeeDue: 0, priceSnapshot: null, deposit: null, allowedActions: ['approve', 'reject'] }), headers: { ETag: '"v1"' } };
      if (path === '/customers/KH-1/rental-history') return { body: {
        customer: { fullName: 'Lê Thảo' }, items: [], summary: { totalOrders: 0, completedOrders: 0, lateReturns: 0, cancelledOrders: 0, incidents: 0 },
        riskAssessment: { score: 0.5, threshold: 0.3 },
      } };
      if (path.endsWith('/reject')) return { body: order({ status: 'REJECTED' }) };
      if (path === '/rental-orders') return { body: { items: [], meta: { total: 0 } } };
      return undefined;
    });
    renderApp('/don/DT-1');
    const user = userEvent.setup();
    expect(await screen.findByText('Lê Thảo')).toBeInTheDocument();
    expect(screen.getByText('Chưa chốt giá')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Từ chối' }));
    await user.type(await screen.findByLabelText(/Lý do từ chối/), 'Không đủ điều kiện');
    await user.click(screen.getByRole('button', { name: 'Từ chối đơn' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/reject'))?.body).toEqual({ reason: 'Không đủ điều kiện' }));
  });

  it('xác nhận thu hồi theo phiên bản xe của đơn đang thuê', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: order({ status: 'OVERDUE', rentalFeeDue: 0 }) };
      if (path === '/vehicles/V-1') return { body: { status: 'OUT_OF_SERVICE', plate: '51A-123.45' }, headers: { ETag: '"v8"' } };
      if (path.endsWith('/recover')) return { body: {} };
      return undefined;
    });
    renderApp('/don/DT-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Xác nhận thu hồi xe' }));
    await user.click(await screen.findByRole('button', { name: 'Đã thu hồi' }));
    expect(await screen.findByText(/Nhân viên có thể nhận lại xe/)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/recover'))?.headers.get('If-Match')).toBe('"v8"');
  });
  it('liệt kê đơn, lọc theo trạng thái gửi lên API, tìm theo biển số, mở chi tiết', async () => {
    const calls = stubApi(({ path, url }) => {
      if (path === '/rental-orders') {
        const all = [order({ customerName: 'Lê Thảo' }), order({ id: 'DT-2', status: 'IN_PROGRESS', customerName: 'Ngô Tuấn', vehicle: { plate: '59X-999.99', modelName: 'Honda Vision' } })];
        const q = url.searchParams.get('q');
        const items = q ? all.filter((o) => (o.vehicle.plate as string).toLowerCase().includes(q.toLowerCase())) : all;
        return { body: { items, meta: { total: items.length } } };
      }
      if (path === '/rental-orders/DT-1') return { body: order() };
      if (path === '/rental-orders/DT-1/timeline') return { body: { items: [{ at: '2026-12-06T08:00:00+07:00', entityType: 'RentalOrder', entityId: 'DT-1', transition: 'R03', label: 'Đơn được xác nhận', actor: 'Hệ thống' }] } };
      return url ? undefined : undefined;
    });
    renderApp('/don');
    const user = userEvent.setup();
    expect(await screen.findByText('Đã xác nhận')).toBeInTheDocument();
    expect(screen.getByText('Đang thuê')).toBeInTheDocument();
    expect(await screen.findByText('Lê Thảo')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Tìm theo mã đơn/), '59x');
    await waitFor(() => expect(calls.some((c) => c.path === '/rental-orders' && c.url.searchParams.get('q') === '59x')).toBe(true));
    await waitFor(() => expect(screen.queryByText('DT-1')).not.toBeInTheDocument());
    expect(screen.getByText('DT-2')).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/Tìm theo mã đơn/));
    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'IN_PROGRESS');
    await waitFor(() => expect(calls.some((c) => c.path === '/rental-orders' && c.url.searchParams.get('status') === 'IN_PROGRESS')).toBe(true));
    await user.click(await screen.findByRole('button', { name: 'DT-2' }));
  });

  it('chi tiết đơn hiện tiền, cọc và dòng thời gian; không có mã chuyển trạng thái', async () => {
    stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: order({ lateFee: 120000 }) };
      if (path === '/rental-orders/DT-1/timeline') return { body: { items: [{ at: '2026-12-06T08:00:00+07:00', entityType: 'RentalOrder', entityId: 'DT-1', transition: 'R03', label: 'Đơn được xác nhận', actor: 'Hệ thống' }] } };
      return undefined;
    });
    renderApp('/don/DT-1');
    expect(await screen.findByText('Đơn được xác nhận')).toBeInTheDocument();
    expect(screen.getByText('1.600.000 đ')).toBeInTheDocument();
    expect(screen.getByText('120.000 đ')).toBeInTheDocument();
    expect(screen.queryByText('R03')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đổi xe / Hủy' })).toBeInTheDocument();
  });
});

it('QT-15 hiển thị khoản chờ chi dù trạng thái cọc đã đóng', async () => {
  const deposit = { ...order().deposit, status: 'REFUNDED' };
  stubApi(({ path }) => path === '/rental-orders/DT-1'
    ? { body: order({ status: 'CANCELLED', rentalFeeDue: 0, pendingCashRefund: 5000000, deposit }) } : undefined);
  renderApp('/don/DT-1');
  expect(await screen.findByText('Chờ hoàn cọc tại quầy')).toBeInTheDocument();
  expect(screen.queryByText('Đã hoàn cọc')).not.toBeInTheDocument();
});

describe('QT-14 Đổi xe hoặc hủy đơn', () => {
  const h = (extra?: Handler): Handler => (r) => {
    if (r.path === '/rental-orders/DT-1') return { body: order(), headers: { ETag: '"o1"' } };
    if (r.path === '/rental-orders/DT-1/vehicle-swap-options') return { body: { sameModel: [{ id: 'V-2', plate: '51A-222.22' }], otherModels: [{ vehicleModelId: 'CITY', name: 'Honda City', dailyRate: 900000, rateDifference: 100000 }] } };
    return extra?.(r);
  };

  it('đổi sang xe cùng mẫu gửi mã xe, lý do và If-Match', async () => {
    const calls = stubApi(h((r) => (r.path.endsWith('/vehicle-swap') ? { body: order({ vehicle: { plate: '51A-222.22', modelName: 'Toyota Vios' } }) } : undefined)));
    renderApp('/don/DT-1/doi-xe');
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('51A-222.22'));
    await user.type(screen.getByLabelText(/^Lý do/), 'Xe cũ cần sửa gấp');
    await user.click(screen.getByRole('button', { name: 'Đổi xe' }));
    expect(await screen.findByText(/Đã đổi xe/)).toBeInTheDocument();
    expect(screen.getByText('Toyota Vios · 51A-222.22')).toBeInTheDocument();
    const c = calls.find((x) => x.path.endsWith('/vehicle-swap'));
    expect(c?.body).toEqual({ reason: 'Xe cũ cần sửa gấp', vehicleId: 'V-2' });
    expect(c?.headers.get('If-Match')).toBe('"o1"');
  });

  it('hiện lý do khi hợp đồng đã ký chưa cho phép đổi mẫu', async () => {
    stubApi(h((r) => r.path.endsWith('/vehicle-swap') ? {
      status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code: 'SUBSTITUTION_NOT_IN_CONTRACT', target: 'vehicleModelId' }] },
    } : undefined));
    renderApp('/don/DT-1/doi-xe');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Đổi sang mẫu cùng loại' }));
    await user.click(screen.getByLabelText(/Honda City/));
    await user.type(screen.getByLabelText(/^Lý do/), 'Xe đã phân không đủ điều kiện');
    await user.click(screen.getByRole('button', { name: 'Đổi xe' }));
    expect(await screen.findByText('Hợp đồng đã ký chưa có điều khoản thay xe khác mẫu')).toBeInTheDocument();
  });

  it('mẫu cùng loại hiện chênh giá; hết xe thì báo và gợi ý', async () => {
    stubApi(h((r) => (r.path.endsWith('/vehicle-swap') ? { status: 409, body: { status: 409, code: 'NO_VEHICLE_AVAILABLE' } } : undefined)));
    renderApp('/don/DT-1/doi-xe');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Đổi sang mẫu cùng loại' }));
    expect(screen.getByText(/cao hơn 100.000 đ/)).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Honda City/));
    await user.type(screen.getByLabelText(/^Lý do/), 'Không còn xe cùng mẫu');
    await user.click(screen.getByRole('button', { name: 'Đổi xe' }));
    expect(await screen.findByText(/Không còn xe trống thay thế/)).toBeInTheDocument();
  });

  it('hủy do cơ sở phải chọn nguyên nhân, xác nhận hoàn đủ cọc và tiền thuê đã thu', async () => {
    const calls = stubApi(h((r) => {
      if (r.path.endsWith('/cancellation-quote')) return { body: { cancellable: true, refundAmount: 5000000, forfeitAmount: 0, rentalRefund: 1600000 } };
      if (r.path.endsWith('/cancel')) return { body: order({ status: 'CANCELLED', pendingCashRefund: 5000000, pendingRentalRefund: 1600000 }) };
      return undefined;
    }));
    renderApp('/don/DT-1/doi-xe');
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Hủy đơn' }))[0]!);
    await user.type(screen.getByLabelText(/^Lý do/), 'Xe hỏng không có xe thay');
    expect(screen.getAllByRole('button', { name: 'Hủy đơn' }).at(-1)).toBeDisabled();
    expect(calls.some((c) => c.path.endsWith('/cancellation-quote'))).toBe(false);
    await user.click(screen.getByRole('radio', { name: 'Do cơ sở' }));
    expect(await screen.findByText('5.000.000 đ')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/cancellation-quote'))?.url.searchParams.get('cause')).toBe('FACILITY');
    await user.click(screen.getAllByRole('button', { name: 'Hủy đơn' }).at(-1)!);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Hủy đơn' }));
    expect(await screen.findByRole('button', { name: 'Xem đơn' })).toBeInTheDocument();
    expect(screen.getByText(/Chờ hoàn cọc tại quầy.*5.000.000 đ.*1.600.000 đ/)).toBeInTheDocument();
    expect(calls.filter((c) => c.path.endsWith('/cancel'))).toHaveLength(1);
    expect(calls.filter((c) => c.path.endsWith('/vehicle-swap-options'))).toHaveLength(1);
    expect(calls.find((c) => c.path.endsWith('/cancel'))?.body).toEqual({ cause: 'FACILITY', reason: 'Xe hỏng không có xe thay' });
  });

  it('không cho hủy khi chưa lấy được báo giá cho nguyên nhân mới', async () => {
    const calls = stubApi(h((r) => {
      if (!r.path.endsWith('/cancellation-quote')) return undefined;
      return r.url.searchParams.get('cause') === 'FACILITY'
        ? { body: { cancellable: true, refundAmount: 5000000, forfeitAmount: 0, rentalRefund: 0 } }
        : { status: 503, body: { status: 503 } };
    }));
    renderApp('/don/DT-1/doi-xe');
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Hủy đơn' }))[0]!);
    await user.type(screen.getByLabelText(/^Lý do/), 'Khách gọi nhờ hủy');
    await user.click(screen.getByLabelText('Do cơ sở'));
    await screen.findByText('5.000.000 đ');
    await user.click(screen.getByLabelText('Theo yêu cầu của khách'));
    await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.queryByText('5.000.000 đ')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Hủy đơn' }).at(-1)).toBeDisabled();
    expect(calls.some((c) => c.path.endsWith('/cancel'))).toBe(false);
  });

  it('đổi nguyên nhân sang khách yêu cầu phải báo giá lại và gửi đúng nguyên nhân', async () => {
    const calls = stubApi(h((r) => {
      if (r.path.endsWith('/cancellation-quote')) {
        const forfeitAmount = r.url.searchParams.get('cause') === 'CUSTOMER_REQUEST' ? 1000000 : 0;
        return { body: { cancellable: true, refundAmount: 5000000 - forfeitAmount, forfeitAmount, rentalRefund: 0 } };
      }
      if (r.path.endsWith('/cancel')) return { body: order({ status: 'CANCELLED', pendingCashRefund: 4000000 }) };
      return undefined;
    }));
    renderApp('/don/DT-1/doi-xe');
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Hủy đơn' }))[0]!);
    await user.type(screen.getByLabelText(/^Lý do/), 'Khách gọi nhờ hủy');
    await user.click(screen.getByLabelText('Do cơ sở'));
    await screen.findByText('5.000.000 đ');
    await user.click(screen.getByLabelText('Theo yêu cầu của khách'));
    await screen.findByText('4.000.000 đ');
    expect(screen.queryByText('5.000.000 đ')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Hủy đơn' }).at(-1)!);
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('1.000.000 đ')).toBeInTheDocument();
    expect(dialog.getByText('4.000.000 đ')).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Hủy đơn' }));
    expect(await screen.findByText(/Chờ hoàn cọc tại quầy.*4.000.000 đ/)).toBeInTheDocument();
    const post = calls.find((c) => c.path.endsWith('/cancel'));
    expect(post?.headers.get('If-Match')).toBe('"o1"');
    expect(post?.body).toEqual({ cause: 'CUSTOMER_REQUEST', reason: 'Khách gọi nhờ hủy' });
  });
});

describe('QT-04, QT-05, QT-13 Bàn giao ca', () => {
  const ho = (over: Record<string, unknown> = {}) => ({
    id: 'BG-1', branchId: 'CN-Q1', submittedBy: 'NV-5', submittedByName: 'Mai Anh', branchName: 'Quận 1', shift: { startTime: '07:00', endTime: '15:00' }, status: 'DISCREPANCY', version: 2, notes: '', createdAt: '2026-12-06T08:00:00+07:00', submittedAt: '2026-12-06T08:30:00+07:00', deadlineAt: '2026-12-06T09:30:00+07:00',
    summary: { cashCollected: 1000000, openOrders: ['DT-1'], pendingPickups: [], vehiclesAtBranch: [], openIncidents: [] }, discrepancies: [{ type: 'CASH', description: 'Thiếu 200.000 đ' }], comparison: [{ type: 'CASH', description: 'Thiếu 200.000 đ', declaredValue: 1000000, countedValue: 800000, difference: -200000, photoFileIds: [] }], cashInDrawer: 800000, ...over,
  });
  const users = { items: [{ id: 'NV-5', staffCode: 'NV-0005', name: 'Mai Anh' }, { id: 'NV-6', staffCode: 'NV-0006', name: 'Hồ Nam' }] };

  it('bảng hiện người gửi bằng tên và lối vào xử lý theo trạng thái', async () => {
    stubApi(({ path }) => {
      if (path === '/shift-handovers') return { body: { items: [ho(), ho({ id: 'BG-2', status: 'ESCALATED' }), ho({ id: 'BG-3', status: 'ACKNOWLEDGED', ackBy: 'NV-6', receiverName: 'Hồ Nam' })] } };
      return undefined;
    });
    renderApp('/ca');
    expect(await screen.findByRole('button', { name: 'Xử lý chênh lệch' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xử lý quá hạn' })).toBeInTheDocument();
    expect((await screen.findAllByText('Mai Anh')).length).toBeGreaterThan(0);
    expect(screen.getByText('Hồ Nam')).toBeInTheDocument();
    expect(screen.getAllByText('Quận 1').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/07:00/).length).toBeGreaterThan(0);
    expect(screen.queryByText('NV-5')).not.toBeInTheDocument();
  });

  it('QT-04 hơn 20 bàn giao: có phân trang, trang sau gọi page=2 và giữ bộ lọc ngày', async () => {
    const calls = stubApi(({ path }) => (path === '/shift-handovers' ? { body: { items: [ho()], meta: { total: 101 } } } : undefined));
    renderApp('/ca');
    const user = userEvent.setup();
    expect(await screen.findByText(/Trang 1 · 101 bàn giao/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Ngày gửi'), '2026-12-15');
    await user.click(await screen.findByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/shift-handovers' && c.url.searchParams.get('page') === '2' && c.url.searchParams.get('date') === '2026-12-15')).toBe(true));
  });

  it('QT-05 mở lại bàn giao đã giải quyết chỉ cho xem kết luận', async () => {
    stubApi(({ path }) => path === '/shift-handovers/BG-1'
      ? { body: ho({ status: 'RESOLVED', resolution: 'Đã đối chiếu đủ tiền', resolvedByName: 'Hồ Nam' }) } : undefined);
    renderApp('/ca/BG-1');
    expect(await screen.findByText('Đã đối chiếu đủ tiền')).toBeInTheDocument();
    expect(screen.getByText('Hồ Nam')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ghi nhận kết luận' })).not.toBeInTheDocument();
  });

  it('QT-05 ghi nhận kết luận; không hiện lựa chọn người tiếp nhận', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/shift-handovers/BG-1') return { body: ho(), headers: { ETag: '"h2"' } };
      if (path === '/assignable-users') return { body: users };
      if (path === '/shift-handovers/BG-1/resolve') return { body: ho({ status: 'RESOLVED' }) };
      return undefined;
    });
    renderApp('/ca/BG-1');
    const user = userEvent.setup();
    expect((await screen.findAllByText(/Thiếu 200\.000 đ/)).length).toBeGreaterThan(0);
    expect(screen.getByText('-200.000 đ')).toBeInTheDocument();
    expect(screen.queryByLabelText('Người tiếp nhận')).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /Kết luận/ }), 'Đã đối chiếu, bù tiền');
    await user.click(screen.getByRole('button', { name: 'Ghi nhận kết luận' }));
    expect(await screen.findByText('Chênh lệch đã được giải quyết.')).toBeInTheDocument();
    const c = calls.find((x) => x.path.endsWith('/resolve'));
    expect(c?.body).toEqual({ resolution: 'Đã đối chiếu, bù tiền' });
    expect(c?.headers.get('If-Match')).toBe('"h2"');
  });

  it('QT-13 chỉ định người tiếp nhận (không phải người gửi) hoặc tự tiếp nhận', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/shift-handovers/BG-2') return { body: ho({ id: 'BG-2', status: 'ESCALATED', discrepancies: [] }), headers: { ETag: '"h3"' } };
      if (path === '/assignable-users') return { body: users };
      if (path === '/shift-handovers/BG-2/resolve') return { body: ho({ status: 'RESOLVED' }) };
      return undefined;
    });
    renderApp('/ca/BG-2');
    const user = userEvent.setup();
    const select = await screen.findByLabelText('Người tiếp nhận');
    expect(within(select).queryByText(/Mai Anh/)).not.toBeInTheDocument();
    await waitFor(() => expect(within(select).getByText(/Hồ Nam/)).toBeInTheDocument());
    await user.selectOptions(select, 'NV-6');
    await user.type(screen.getByRole('textbox', { name: /Kết luận/ }), 'Chỉ định ca sau');
    await user.click(screen.getByRole('button', { name: 'Chỉ định người tiếp nhận' }));
    expect(await screen.findByText('Đã chỉ định người tiếp nhận ca.')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/resolve'))?.body).toEqual({ resolution: 'Chỉ định ca sau', assigneeId: 'NV-6' });
  });
});
