import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOrder, renderApp, stubApi } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const queue = {
  date: '2026-12-10', branchIds: ['CN-Q1'], pickups: [], overdue: [], incidentActions: [],
  returns: [{ rentalOrderId: 'DT-1', status: 'IN_PROGRESS', pickupAt: '2099-12-10T08:00:00+07:00', returnAt: '2099-12-12T08:00:00+07:00', vehicleId: 'V-1', vehiclePlate: '51A-123.45', modelName: 'Toyota Vios', customerName: 'Lê Thảo' }],
  readinessChecks: [{ vehicleId: 'V-2', status: 'CLEANING', vehiclePlate: '59-X1 000.01', modelName: 'Honda Vision' }],
  incidentsToVerify: [{ incidentId: 'SC-1', type: 'DAMAGE', verifyDeadlineAt: '2099-12-10T14:00:00+07:00', createdAt: '2026-12-10T08:15:00+07:00', description: 'Trầy xước cản trước', reportedByName: 'Lê Hoa' }],
  maintenanceOrders: [{ maintenanceOrderId: 'LBD-1', status: 'OPEN', vehicleId: 'V-3', vehiclePlate: '51B-999.99', assignedToMe: true, reason: 'Thay má phanh', createdAt: '2026-12-09T09:00:00+07:00', createdByName: 'Phạm Long' }],
};

const handler = () => stubApi((r) => {
  if (r.path === '/work-queue') return { body: queue };
  if (r.path === '/shift-handovers') return { body: { items: [] } };
  if (r.path === '/rental-orders/DT-1') return { body: makeOrder({ customerName: 'Lê Thảo', customerPhone: '0900000007', customerRisk: { score: 0.45, threshold: 0.3 } }) };
  if (r.path === '/rental-orders/DT-1/handover-readiness') return { body: { orderId: 'DT-1', ready: true, conditions: [] } };
  return undefined;
});

describe('Thông tin hiển thị cho nhân viên', () => {
  it('TN-01: mục mới lập hiện thời điểm lập, nội dung, người lập; đơn hiện biển số và tên khách', async () => {
    handler();
    renderApp('/viec-hom-nay');
    expect(await screen.findByText('Trầy xước cản trước')).toBeInTheDocument();
    expect(screen.getByText(/Lập 08:15 10\/12\/2026 · Người lập: Lê Hoa/)).toBeInTheDocument();
    expect(screen.getByText('Thay má phanh')).toBeInTheDocument();
    expect(screen.getByText(/Người lập: Phạm Long/)).toBeInTheDocument();
    expect(screen.getByText('DT-1 · Lê Thảo')).toBeInTheDocument();
    expect(screen.getByText('51A-123.45 · Toyota Vios')).toBeInTheDocument();
    expect(screen.queryByText(/V-1|V-2|V-3/)).not.toBeInTheDocument();
  });

  it('TN-00c: dòng mở rộng hiện xe, khách và việc tiếp theo; có cả xe đang kiểm tra', async () => {
    handler();
    renderApp('/ca');
    const user = userEvent.setup();
    expect(await screen.findByRole('button', { name: /59-X1 000\.01/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Đơn DT-1/ }));
    expect(screen.getByText('Lê Thảo')).toBeInTheDocument();
    expect(screen.getByText('Nhận lại xe khi khách trả')).toBeInTheDocument();
  });

  it('TN-04: hiện tên, điện thoại và tỷ lệ rủi ro của khách', async () => {
    handler();
    renderApp('/don/DT-1');
    expect(await screen.findByRole('link', { name: '0900000007' })).toHaveAttribute('href', 'tel:0900000007');
    expect(screen.getByText(/45% \(ngưỡng duyệt 30%\)/)).toBeInTheDocument();
    expect(screen.queryByText('KH-1')).not.toBeInTheDocument();
  });

  it('TN-19: không hiện tỷ lệ rủi ro ở bước giao xe, nơi khách có thể nhìn màn hình', async () => {
    handler();
    renderApp('/don/DT-1/giao-xe/kiem-tra');
    expect(await screen.findByText(/Lê Thảo/)).toBeInTheDocument();
    expect(screen.queryByText(/Tỷ lệ rủi ro/)).not.toBeInTheDocument();
  });
});

describe('TN-02c Đơn tạo hộ vượt ngưỡng rủi ro', () => {
  it('báo trước, hiện kết quả Chờ duyệt kèm tỷ lệ rủi ro và dẫn về Việc hôm nay', async () => {
    stubApi((r) => {
      if (r.path === '/customer-accounts') return { body: { items: [{ id: 'KH-2', fullName: 'Ngô Tuấn', phone: '0900000002', email: null, riskAssessment: { score: 0.45, threshold: 0.3 } }] } };
      if (r.path === '/availability') return { body: { items: [{ id: 'VIOS', name: 'Toyota Vios', type: 'O_TO', seats: 5, dailyRate: 800000, depositAmount: 5000000 }] } };
      if (r.path === '/rental-orders/quote') return { body: { days: 2, dailyRate: 800000, rentalAmount: 1600000, depositAmount: 5000000, totalAmount: 6600000 } };
      if (r.path === '/rental-orders' && r.method === 'POST') return { status: 202, body: { requestId: 'REQ-1' } };
      if (r.path === '/reservation-requests/REQ-1') return { body: { requestId: 'REQ-1', status: 'SUCCEEDED', rentalOrderId: 'DT-9', orderStatus: 'PENDING_APPROVAL' } };
      return undefined;
    });
    renderApp('/tao-don');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Số điện thoại khách/), '0900000002');
    await user.click(screen.getByRole('button', { name: 'Tìm khách' }));
    await user.click(await screen.findByRole('button', { name: 'Chọn khách' }));
    await user.type(screen.getByLabelText('Nhận xe'), '2099-12-10T08:00');
    await user.type(screen.getByLabelText('Trả xe'), '2099-12-12T08:00');
    await user.click(await screen.findByRole('button', { name: /Toyota Vios/ }));
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.getByText(/đơn sẽ chờ quản lý duyệt/)).toBeInTheDocument();
    await screen.findByText('6.600.000 đ');
    await user.click(screen.getByRole('button', { name: 'Tạo đơn' }));
    expect(await screen.findByText('Chờ duyệt')).toBeInTheDocument();
    expect(screen.getByText(/45% \(ngưỡng duyệt 30%\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về Việc hôm nay' })).toHaveAttribute('href', '/viec-hom-nay');
    expect(screen.queryByRole('link', { name: 'Thu cọc tại quầy' })).not.toBeInTheDocument();
  });
});
