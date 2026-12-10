import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const incident = (over: Record<string, unknown> = {}) => ({
  id: 'SC-1', rentalOrderId: 'DT-1', vehicleId: 'V-1', branchId: 'CN-Q1', type: 'DAMAGE', description: 'Trầy xước cản trước', photoFileIds: ['F1'], status: 'PROPOSAL', version: 2,
  createdAt: '2026-12-06T08:00:00+07:00', source: 'STAFF', reportedBy: 'NV-0010', reportedByName: 'Mai Anh', verifiedByName: 'Hồ Nam', typeLabel: 'Hư hỏng', allowedActions: ['decision'], blockedActions: [], verifyDeadlineAt: null, vehiclePlate: '51A-123.45', customerName: 'Lê Thảo', returnedByName: 'Nguyễn Văn',
  verification: { findings: 'Có vết trầy thật', by: 'NV-0011', at: '2026-12-06T09:00:00+07:00' }, decision: null, ...over,
});
const tier = { severity: 'MEDIUM', priority: 'URGENT', suggestedAction: 'Kiểm tra hư hỏng và khấu trừ', suggestedDeductionAmount: 1500000 };
const proposal = (over: Record<string, unknown> = {}) => ({ incidentId: 'SC-1', generatedBy: 'RP-01', aiAvailable: true, ...tier, baseline: tier, ai: { ...tier, severity: 'HIGH', rationale: 'Phân loại theo nội dung xác minh.' }, ...over });

function handler(inc = incident(), prop = proposal(), extra?: Handler): Handler {
  return (r) => {
    if (r.path === '/decision-inbox') return { body: { items: [{ type: 'AI_PROPOSAL', entityType: 'Incident', entityId: 'SC-1', branchId: 'CN-Q1', summary: 'x', priority: 'URGENT', sentAt: '2026-12-06T08:00:00+07:00' }], meta: { total: 1, countsByType: { AI_PROPOSAL: 1 }, totalPending: 1 } } };
    if (r.path === '/incidents/SC-1') return { body: inc, headers: { ETag: '"i2"' } };
    if (r.path === '/incidents/SC-1/proposal') return { body: prop };
    return extra?.(r);
  };
}
const open = '/hop-thu/AI_PROPOSAL~SC-1';

describe('QT-06 Xét duyệt đề xuất xử lý sự cố', () => {
  it('hiện ngữ cảnh, khung AI với thang mới và thông báo khách sửa được; phê duyệt gửi nội dung đã sửa kèm If-Match', async () => {
    const calls = stubApi(handler(incident(), proposal(), (r) => (r.path === '/incidents/SC-1/decision' ? { body: incident({ status: 'PROCESSED' }) } : undefined)));
    renderApp(open);
    const user = userEvent.setup();
    expect(await screen.findByText('Lê Thảo')).toBeInTheDocument();
    expect(screen.getByText('51A-123.45')).toBeInTheDocument();
    expect(screen.getByText('Nguyễn Văn')).toBeInTheDocument();
    expect(screen.getByText('Mai Anh')).toBeInTheDocument();
    expect(screen.getByText('Hồ Nam')).toBeInTheDocument();
    expect(screen.queryByText(/NV-00/)).not.toBeInTheDocument();
    expect(screen.getByText('Mức độ phương án sự cố')).toBeInTheDocument();
    const base = screen.getByRole('region', { name: 'Mức nền theo luật' });
    expect(within(base).getByText('Trung bình')).toBeInTheDocument();
    const ai = screen.getByRole('region', { name: 'Đề xuất của AI' });
    expect(within(ai).getByText('Cao')).toBeInTheDocument();
    expect(within(ai).getByText('Khẩn')).toBeInTheDocument();
    const box = screen.getByLabelText(/Nội dung gửi Lê Thảo/);
    expect(box).toHaveValue('Sự cố đã được xử lý, khoản khấu trừ 1.500.000 đ.');
    await user.clear(box);
    await user.type(box, 'Chúng tôi đã xử lý sự cố của bạn.');
    await user.click(screen.getByRole('button', { name: 'Phê duyệt' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/decision'))?.body).toEqual({ decision: 'APPROVE', customerMessage: 'Chúng tôi đã xử lý sự cố của bạn.' }));
    expect(calls.find((c) => c.path.endsWith('/decision'))?.headers.get('If-Match')).toBe('"i2"');
  });

  it('điều chỉnh bắt buộc lý do và gửi các trường đã sửa', async () => {
    const calls = stubApi(handler(incident(), proposal(), (r) => (r.path === '/incidents/SC-1/decision' ? { body: incident({ status: 'PROCESSED' }) } : undefined)));
    renderApp(open);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Điều chỉnh' }));
    const drawer = await screen.findByRole('dialog', { name: 'Điều chỉnh phương án' });
    const save = within(drawer).getByRole('button', { name: 'Lưu điều chỉnh' });
    expect(save).toBeDisabled();
    await user.selectOptions(within(drawer).getByLabelText('Mức độ nghiêm trọng'), 'HIGH');
    await user.clear(within(drawer).getByLabelText(/Khoản khấu trừ/));
    await user.type(within(drawer).getByLabelText(/Khoản khấu trừ/), '2000000');
    await user.type(within(drawer).getByLabelText(/Lý do điều chỉnh/), 'Hư hỏng nặng hơn');
    await user.click(save);
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/decision'))?.body).toMatchObject({ decision: 'ADJUST', severity: 'HIGH', priority: 'URGENT', deductionAmount: 2000000, reason: 'Hư hỏng nặng hơn' }));
  });

  it('từ chối đề xuất vẫn là một quyết định có phương án do ROM xác định', async () => {
    const calls = stubApi(handler(incident(), proposal(), (r) => (r.path === '/incidents/SC-1/decision' ? { body: incident({ status: 'PROCESSED' }) } : undefined)));
    renderApp(open);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Từ chối đề xuất' }));
    const drawer = await screen.findByRole('dialog', { name: 'Từ chối đề xuất' });
    await user.type(within(drawer).getByLabelText(/Lý do từ chối đề xuất/), 'Không phù hợp');
    await user.click(within(drawer).getByRole('button', { name: 'Từ chối đề xuất' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/decision'))?.body).toMatchObject({ decision: 'REJECT', reason: 'Không phù hợp', action: 'Kiểm tra hư hỏng và khấu trừ', severity: 'MEDIUM' }));
  });

  it('người ghi nhận không tự duyệt: nút tắt kèm hướng dẫn (QT-06d)', async () => {
    stubApi(handler(incident({ allowedActions: [], blockedActions: ['CONFLICT_OF_DUTY'] })));
    renderApp(open);
    expect(await screen.findByText(/không tự duyệt được/)).toBeInTheDocument();
    for (const name of ['Phê duyệt', 'Điều chỉnh', 'Từ chối đề xuất']) expect(screen.getByRole('button', { name })).toBeDisabled();
  });

  it('chỉ có mức nền theo luật: banner trung tính, không nhắc dịch vụ học máy (QT-06c)', async () => {
    stubApi(handler(incident(), proposal({ aiAvailable: false, generatedBy: 'RULES', ai: null })));
    renderApp(open);
    expect(await screen.findByText(/Chưa có đề xuất, đang hiển thị mức nền theo luật/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Mức nền theo luật' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Đề xuất của AI' })).not.toBeInTheDocument();
    expect(screen.queryByText(/học máy|RP-01/)).not.toBeInTheDocument();
  });
});
