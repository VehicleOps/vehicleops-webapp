import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, stubApi } from '../test-utils';
import type { Incident } from '../types';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const incident = (over: Partial<Incident> = {}): Incident => ({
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

describe('QT-06 người ghi nhận (D-63)', () => {
  it('lấy tên từ recordedByName của chi tiết sự cố, không còn "Chưa có tên"', async () => {
    stubApi(handler(incident({ reportedByName: undefined, recordedByName: 'Mai Anh' })));
    renderApp(open);
    expect(await screen.findByText('Mai Anh')).toBeInTheDocument();
    expect(screen.queryByText('Chưa có tên')).toBeNull();
  });
});

describe('QT-06 Xét duyệt đề xuất xử lý sự cố', () => {
  it('mở lại quyết định từ danh sách và chỉ xin đường dẫn ảnh khi người dùng chọn xem', async () => {
    const row = incident({ status: 'PROCESSED', allowedActions: [] });
    const detail: Incident = { ...row, verification: { by: 'NV-0011', at: '2026-12-06T09:00:00+07:00', findings: 'Cản trước bị móp' }, decision: {
      decision: 'ADJUST', severity: 'HIGH', priority: 'URGENT', action: 'Thay cản trước', blocksOperation: true,
      deductionAmount: 50000, reason: 'Đã kiểm tra tại quầy', decidedByName: 'Phạm Long', decidedAt: '2026-12-06T10:00:00+07:00',
    } };
    const calls = stubApi(handler(detail, proposal(), (r) => {
      if (r.path === '/incidents') return { body: { items: [row], meta: { total: 1 } } };
      if (r.path === '/files/F1') return { body: { downloadUrl: 'https://files.example/photo.png' } };
      return undefined;
    }));
    renderApp('/su-co/danh-sach');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Xem chi tiết' }));
    const result = within(await screen.findByRole('region', { name: 'Quyết định xử lý' }));
    for (const text of ['Điều chỉnh', 'Thay cản trước', 'Chặn khai thác xe', 'Đã kiểm tra tại quầy', 'Phạm Long']) {
      expect(result.getByText(text)).toBeInTheDocument();
    }
    expect(result.getByText(/50.000/)).toBeInTheDocument();
    expect(screen.getByText('Cản trước bị móp')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Phê duyệt' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith('/proposal') || c.path.startsWith('/files/'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Ảnh bằng chứng 1' }));
    expect(await screen.findByRole('img', { name: 'Ảnh bằng chứng 1' })).toHaveAttribute('src', 'https://files.example/photo.png');
  });

  it('quản lý chủ động chốt mất xe trong điều chỉnh và luôn chặn khai thác', async () => {
    const calls = stubApi(handler(incident({ type: 'VEHICLE_LOST' }), proposal(), (r) =>
      r.path.endsWith('/decision') ? { body: incident({ status: 'PROCESSED' }) } : undefined));
    renderApp('/su-co/SC-1/xet-duyet');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Điều chỉnh' }));
    const lost = screen.getByRole('checkbox', { name: /Xác nhận xe mất/ });
    expect(lost).not.toBeChecked();
    await user.click(lost);
    expect(screen.getByRole('checkbox', { name: 'Chặn khai thác xe' })).toBeDisabled();
    await user.type(screen.getByLabelText(/Lý do điều chỉnh/), 'Đã xác minh');
    await user.click(screen.getByRole('button', { name: 'Chốt mất xe và quyết toán' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/decision'))?.body).toMatchObject({ decision: 'ADJUST', unrecoverable: true, blocksOperation: true }));
  });

  it('xét duyệt trực tiếp theo API thật, không có tiền đề xuất và hiển thị lỗi cọc', async () => {
    const realTier = { severity: 'MEDIUM', priority: 'URGENT', suggestedAction: 'Sửa trước khi khai thác', blocksOperation: true };
    const calls = stubApi(handler(incident(), proposal({ ...realTier, suggestedDeductionAmount: undefined, baseline: realTier, ai: null }), (r) =>
      r.path.endsWith('/decision') ? { status: 422, body: { status: 422, code: 'GUARD_FAILED', errors: [{ code: 'DEPOSIT_NOT_AVAILABLE', target: 'deposit' }] } } : undefined));
    renderApp('/su-co/SC-1/xet-duyet');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Điều chỉnh' }));
    expect(screen.getByLabelText(/Khoản khấu trừ/)).toHaveValue('');
    const block = screen.getByRole('checkbox', { name: 'Chặn khai thác xe' });
    expect(block).toBeChecked();
    await user.click(block);
    await user.type(screen.getByLabelText(/Lý do điều chỉnh/), 'Đã kiểm tra');
    const save = screen.getByRole('button', { name: 'Lưu điều chỉnh' });
    expect(save).toBeEnabled();
    await user.type(screen.getByLabelText(/Khoản khấu trừ/), '50000');
    await user.click(save);
    expect(await screen.findByText(/không còn tiền cọc/)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/decision'))?.body).toMatchObject({ blocksOperation: false, deductionAmount: 50000 });
  });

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
