import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const inc = (over: Record<string, unknown> = {}) => ({
  id: 'SC-1', rentalOrderId: 'DT-1', vehicleId: 'XE-1', branchId: 'CN-Q1', type: 'DAMAGE', description: 'Xước cản', photoFileIds: [], status: 'RECORDED', version: 1,
  createdAt: '2026-12-06T08:00:00+07:00', source: 'STAFF', reportedBy: 'NV-5', verifyDeadlineAt: new Date(Date.now() - 90 * 60_000).toISOString(),
  vehiclePlate: '51A-123.45', customerName: 'Lê Thảo', returnedByName: 'Hồ Nam', verification: null, decision: null, ...over,
});

describe('QT-12 Danh sách sự cố', () => {
  it('quá hạn xác minh hiện "Quá hạn" và nút phân công; đủ cột xe, khách, người trả xe, đơn', async () => {
    stubApi(({ path }) => {
      if (path === '/incidents') return { body: { items: [inc(), inc({ id: 'SC-2', status: 'PROPOSAL', verifyDeadlineAt: null, proposal: { severity: 'HIGH', priority: 'URGENT', suggestedAction: 'x', suggestedDeductionAmount: 0 } })], meta: { total: 2 } } };
      return undefined;
    });
    renderApp('/su-co/danh-sach');
    expect(await screen.findByText(/Quá hạn 1 giờ (29|30) phút/)).toBeInTheDocument();
    expect(screen.getAllByText('51A-123.45').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Hồ Nam').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Phân công xác minh' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xét duyệt' })).toBeInTheDocument();
    expect(screen.getByText('Cao')).toBeInTheDocument();
  });
});

describe('QT-17 Phân công', () => {
  it('chọn sự cố chưa xác minh giao việc xác minh cho nhân viên cùng chi nhánh', async () => {
    const calls = stubApi(({ path, method }) => {
      if (path === '/incidents') return { body: { items: [inc()], meta: { total: 1 } } };
      if (path === '/assignable-users') return { body: { items: [{ id: 'NV-6', staffCode: 'NV-0006', name: 'Hồ Nam' }] } };
      if (path === '/assignments' && method === 'POST') return { status: 201, body: { id: 'PC-1' } };
      return undefined;
    });
    renderApp('/su-co/phan-cong?incident=SC-1');
    const user = userEvent.setup();
    expect(await screen.findByText(/Việc cần giao: Xác minh sự cố/)).toBeInTheDocument();
    await user.selectOptions(await screen.findByLabelText(/Người thực hiện/), 'NV-6');
    await user.click(screen.getByRole('button', { name: 'Phân công' }));
    expect(await screen.findByText(/Đã phân công xác minh sự cố cho Hồ Nam/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST' && c.path === '/assignments')?.body).toEqual({ targetType: 'INCIDENT', targetId: 'SC-1', staffId: 'NV-6' });
  });
});

describe('QT-17 Phân công, nhiều hơn một trang', () => {
  it('sự cố trong liên kết nằm ngoài trang đầu vẫn chọn được và giao được việc', async () => {
    const calls = stubApi(({ path, method, url }) => {
      if (path === '/incidents' && method === 'GET') return { body: { items: [inc({ id: 'SC-A' })], meta: { total: 101 } } };
      if (path === '/incidents/SC-101') return { body: inc({ id: 'SC-101', status: 'PROCESSED' }) };
      if (path === '/assignable-users') return { body: { items: [{ id: 'NV-6', staffCode: 'NV-0006', name: 'Hồ Nam' }] } };
      if (path === '/assignments' && method === 'POST') return { status: 201, body: { id: 'PC-1' } };
      void url;
      return undefined;
    });
    renderApp('/su-co/phan-cong?incident=SC-101');
    const user = userEvent.setup();
    expect(await screen.findByText(/Việc cần giao: Thực hiện phương án đã duyệt/)).toBeInTheDocument();
    expect(screen.getByText(/Trang 1 · 101 sự cố/)).toBeInTheDocument();
    await user.selectOptions(await screen.findByLabelText(/Người thực hiện/), 'NV-6');
    await user.click(screen.getByRole('button', { name: 'Phân công' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/assignments')?.body).toEqual({ targetType: 'INCIDENT', targetId: 'SC-101', staffId: 'NV-6' }));
  });
  it('trang sau gọi API với page=2', async () => {
    const calls = stubApi(({ path }) => (path === '/incidents' ? { body: { items: [inc()], meta: { total: 101 } } } : undefined));
    renderApp('/su-co/phan-cong');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/incidents' && c.url.searchParams.get('page') === '2')).toBe(true));
  });
});

describe('QT-16 Vi phạm giao thông', () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(await screen.findByLabelText(/Biển số/), '51a-123.45');
    await user.type(screen.getByLabelText(/Thời điểm vi phạm/), '2026-12-05T10:00');
    await user.type(screen.getByLabelText(/Địa điểm vi phạm/), 'Nguyễn Huệ, Quận 1');
    await user.type(screen.getByLabelText(/Mã lỗi vi phạm/), 'VUOT_DEN_DO');
    await user.type(screen.getByLabelText(/Hạn xử lý/), '2026-12-20T17:00');
    await user.click(screen.getByRole('button', { name: 'Đối chiếu' }));
  };
  it('khớp đơn: sửa nội dung thông báo, xác nhận tạo sự cố và không nói đã khấu trừ', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/traffic-violations/reconciliations') return { status: 201, body: { id: 'VP-1', result: 'MATCHED', amount: null, rentalOrderId: 'DT-1', customer: { id: 'KH-1', fullName: 'Lê Thảo' }, draftNotice: 'Vui lòng xác nhận khoản phạt.' } };
      if (path === '/traffic-violations/VP-1/confirm') return { body: { id: 'VP-1', status: 'CONFIRMED', incidentId: 'SC-9' } };
      return undefined;
    });
    renderApp('/su-co/vi-pham');
    const user = userEvent.setup();
    await fill(user);
    expect(await screen.findByText('Khớp đơn thuê')).toBeInTheDocument();
    await user.type(screen.getAllByRole('spinbutton', { name: /Mức phạt/ }).at(-1)!, '300000');
    await user.click(screen.getByRole('button', { name: 'Xác nhận và thông báo' }));
    expect(await screen.findByText(/Sự cố SC-9 đã được tạo/)).toBeInTheDocument();
    expect(screen.queryByText(/đã khấu trừ/)).not.toBeInTheDocument();
    expect(calls.find((c) => c.path === '/traffic-violations/reconciliations')?.body).toMatchObject({ plate: '51A-123.45', location: 'Nguyễn Huệ, Quận 1', violationCode: 'VUOT_DEN_DO' });
    expect(calls.find((c) => c.path.endsWith('/confirm'))?.body).toEqual({ amount: 300000, notice: 'Vui lòng xác nhận khoản phạt.' });
    await user.click(screen.getByText('Xử lý vi phạm khác'));
    for (const label of [/Biển số/, /Thời điểm vi phạm/, /Địa điểm vi phạm/, /Mã lỗi vi phạm/, /Hạn xử lý/, /Mức phạt/]) {
      expect(screen.getByLabelText(label)).not.toHaveValue();
    }
  });
  it('sửa phiếu xóa kết quả khớp và lỗi của lần xác nhận trùng, chỉ có một mức phạt', async () => {
    const calls = stubApi(({ path }) => {
      if (path.endsWith('/reconciliations')) return { body: { id: 'VP-1', result: 'MATCHED', rentalOrderId: 'DT-1', customer: { fullName: 'Lê Thảo' }, draftNotice: 'Thông báo phạt' } };
      if (path.endsWith('/confirm')) return { status: 409, body: { code: 'INVALID_TRANSITION', status: 409 } };
      return undefined;
    });
    renderApp('/su-co/vi-pham');
    const user = userEvent.setup();
    fireEvent.change(await screen.findByLabelText(/Mức phạt/), { target: { value: '900000' } });
    await fill(user);
    await screen.findByText('Khớp đơn thuê');
    const amount = screen.getByRole('spinbutton', { name: /Mức phạt/ });
    expect(amount).toHaveValue(900000);
    fireEvent.change(amount, { target: { value: '600000' } });
    await user.click(screen.getByRole('button', { name: 'Xác nhận và thông báo' }));
    await screen.findByText(/đã được ghi nhận/);
    expect(calls.find((c) => c.path.endsWith('/confirm'))?.body).toMatchObject({ amount: 600000 });
    for (const label of [/Biển số/, /Địa điểm vi phạm/, /Mã lỗi vi phạm/, /Hạn xử lý/, /Thời điểm vi phạm/]) {
      const input = screen.getByLabelText(label) as HTMLInputElement;
      const old = input.value;
      fireEvent.change(input, { target: { value: '' } });
      expect(screen.queryByText('Khớp đơn thuê')).not.toBeInTheDocument();
      expect(screen.queryByText('Xác nhận và thông báo')).not.toBeInTheDocument();
      fireEvent.change(input, { target: { value: old } });
      await user.click(screen.getByRole('button', { name: 'Đối chiếu' }));
      await screen.findByText('Khớp đơn thuê');
      expect(screen.queryByText(/đã được ghi nhận/)).not.toBeInTheDocument();
    }
    expect(calls.filter((c) => c.path.endsWith('/confirm'))).toHaveLength(1);
  });
  it('ngoài thời gian thuê và biển số không khớp hiện thông báo riêng', async () => {
    let result = 'OUTSIDE_RENTAL';
    stubApi(({ path }) => (path === '/traffic-violations/reconciliations' ? { status: 201, body: { id: 'VP-2', result, amount: null, rentalOrderId: null, customer: null, draftNotice: null } } : undefined));
    renderApp('/su-co/vi-pham');
    const user = userEvent.setup();
    await fill(user);
    expect(await screen.findByText(/ngoài thời gian thuê, cơ sở chịu/)).toBeInTheDocument();
    result = 'PLATE_NOT_FOUND';
    await user.click(screen.getByRole('button', { name: 'Đối chiếu' }));
    expect(await screen.findByText(/không khớp phương tiện nào/)).toBeInTheDocument();
  });
});

describe('QT-18, QT-19 Báo cáo', () => {
  it('đổi chi nhánh từ cả hai bộ chọn và giữ lựa chọn, kỳ khi chuyển tab', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/reports/operations') return { body: { empty: true, kpis: {}, series: [] } };
      if (path === '/reports/service-reviews') return { body: { current: { count: 0, average: null, distribution: [] }, previous: { count: 0, average: null } } };
      return undefined;
    });
    renderApp('/bao-cao?branch=CN-Q3');
    const user = userEvent.setup();
    await screen.findByText('Không có dữ liệu trong kỳ này');
    const selectors = screen.getAllByRole('combobox', { name: 'Chi nhánh' });
    expect(selectors).toHaveLength(2);
    expect(selectors[1]).toHaveValue('CN-Q3');
    await user.selectOptions(selectors[0]!, 'CN-Q1');
    expect(selectors[1]).toHaveValue('CN-Q1');
    await user.selectOptions(selectors[1]!, 'CN-Q3');
    expect(selectors[0]).toHaveValue('CN-Q3');
    await user.click(screen.getByRole('button', { name: 'Hôm nay' }));
    await user.click(screen.getByRole('link', { name: 'Đánh giá dịch vụ' }));
    await screen.findByText('Chưa có đánh giá trong kỳ này');
    expect(screen.getByRole('button', { name: 'Hôm nay' })).toHaveAttribute('aria-pressed', 'true');
    expect(calls.find((c) => c.path === '/reports/service-reviews')?.url.searchParams.get('branchId')).toBe('CN-Q3');
    expect(calls.some((c) => c.path === '/reports/operations' && c.url.searchParams.get('branchId') === 'CN-Q1')).toBe(true);
  });
  const kpi = (value: number | null, previous: number | null, changePercent: number | null) => ({ value, previous, changePercent });
  it('thẻ rút gọn tiền k/tr VNĐ, so sánh kỳ trước, chỉ viền thẻ có thay đổi lớn', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/reports/operations') return { body: { from: '', to: '', branchIds: ['CN-Q1'], empty: false,
        kpis: { revenue: kpi(12_500_000, 12_000_000, 4.2), orders: kpi(20, 20, 0), utilizationRate: kpi(0.62, 0.6, null), averageRentalHours: kpi(30, 28, 7), incidents: kpi(7, 8, -12.5), overdueOrders: kpi(1, 1, 0), cancelledOrders: kpi(0, 0, null) },
        series: [{ date: '2026-12-01', revenue: 1000, orders: 1, incidents: 0 }, { date: '2026-12-02', revenue: 3000, orders: 2, incidents: 0 }] } };
      return undefined;
    });
    renderApp('/bao-cao/van-hanh');
    expect((await screen.findAllByText('12,5 tr VNĐ')).length).toBeGreaterThan(0);
    const incidents = screen.getByRole('article', { name: 'Sự cố' });
    expect(incidents).toHaveClass('kpi-card--good');
    expect(within(incidents).getByText(/-12,5% so với kỳ trước · có lợi/)).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Doanh thu' })).not.toHaveClass('kpi-card--good');
    expect(screen.getByRole('img', { name: /Doanh thu theo ngày/ })).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/reports/operations' && c.url.searchParams.get('compareTo') === 'previous')).toBe(true);
  });
  it('chưa có kỳ trước thì không tô có lợi hay bất lợi', async () => {
    stubApi(({ path }) => (path === '/reports/operations' ? { body: { from: '', to: '', branchIds: ['CN-Q1'], empty: false,
      kpis: { revenue: kpi(4_800_000, 0, null), orders: kpi(3, 0, null), utilizationRate: kpi(0.07, null, null), averageRentalHours: kpi(40, null, null), incidents: kpi(0, null, null), overdueOrders: kpi(0, null, null), cancelledOrders: kpi(0, null, null) },
      series: [{ date: '2026-12-01', revenue: 4_800_000, orders: 3, incidents: 0 }] } } : undefined));
    renderApp('/bao-cao/van-hanh');
    const revenue = await screen.findByRole('article', { name: 'Doanh thu' });
    expect(revenue).not.toHaveClass('kpi-card--good');
    expect(screen.getByRole('article', { name: 'Số đơn' })).not.toHaveClass('kpi-card--good');
    expect(within(revenue).getByText('Chưa có kỳ trước để so sánh')).toBeInTheDocument();
    expect(screen.queryByText(/có lợi|bất lợi/)).not.toBeInTheDocument();
  });
  it('không có dữ liệu hiện trạng thái rỗng', async () => {
    stubApi(({ path }) => (path === '/reports/operations' ? { body: { from: '', to: '', branchIds: [], empty: true, kpis: {}, series: [] } } : undefined));
    renderApp('/bao-cao/van-hanh');
    expect(await screen.findByText('Không có dữ liệu trong kỳ này')).toBeInTheDocument();
  });
  it('đánh giá dịch vụ hiện điểm trung bình, phân bố và nhận xét', async () => {
    stubApi(({ path }) => (path === '/reports/service-reviews' ? { body: { from: '', to: '', branchIds: [],
      current: { count: 4, average: 4.5, distribution: [1, 2, 3, 4, 5].map((n) => ({ rating: n, count: n === 5 ? 2 : n === 4 ? 2 : 0 })) },
      previous: { count: 2, average: 4, distribution: [] }, recentComments: [{ rating: 5, comments: { staff: 'Nhiệt tình' }, at: '2026-12-05T08:00:00+07:00', branchId: 'CN-Q1' }] } } : undefined));
    renderApp('/bao-cao/danh-gia');
    expect(await screen.findByText('4,5 / 5')).toBeInTheDocument();
    expect(screen.getByText(/\+0,5 điểm so với kỳ trước/)).toBeInTheDocument();
    expect(screen.getByText('Nhiệt tình')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('meter', { name: '5 sao' })).toBeInTheDocument());
  });
});
