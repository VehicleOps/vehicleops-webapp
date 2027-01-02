import 'fake-indexeddb/auto';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GROUPS, emptyDraft } from '../inspection';
import { opsDrafts, opsQueue } from '../offline';
import { renderApp, stubApi } from '../test-utils';
import type { Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const photos = ['F-1', 'F-2', 'F-3', 'F-4'];
const sections = Object.fromEntries(GROUPS.map((g) => [g, { items: [], photoFileIds: [] as string[] }])) as Record<string, Record<string, unknown>>;
sections.ODO = { items: [], odo: 1500, photoFileIds: ['F-9'] };
sections.NHIEN_LIEU = { items: [], energyLevel: 70, photoFileIds: [] };
sections.NGOAI_THAT = { items: [{ code: 'VO', condition: 'DAMAGED', note: 'Móp cửa sau' }], photoFileIds: photos };

const server = (id: string, status = 'IN_PROGRESS'): Handler => ({ path, method }) =>
  path === `/inspections/${id}` && method === 'GET' ? { body: { id, type: 'HANDOVER', status, sections }, headers: { ETag: '"i1"' } } : undefined;
const url = (id: string) => `/bien-ban/${id}?don=DT-1&loai=HANDOVER`;
const offline: Handler = ({ path }) => {
  if (path.startsWith('/inspections/')) throw new TypeError('offline');
  return undefined;
};

describe('TN-12 nạp lại biên bản từ máy chủ', () => {
  it('không có bản nháp: dựng lại số km, mức năng lượng, tình trạng, ghi chú và ảnh', async () => {
    stubApi(server('INSP-L1'));
    renderApp(url('INSP-L1'));
    expect(await screen.findByText('Nhóm đã lưu: 6/6')).toBeInTheDocument();
    expect(screen.getByLabelText('Số km hiện tại')).toHaveValue('1500');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Nhiên liệu hoặc pin/ }));
    expect(screen.getByLabelText('Mức nhiên liệu hoặc pin (%)')).toHaveValue('70');
    await user.click(screen.getByRole('button', { name: /Ngoại thất/ }));
    const group = screen.getByRole('region', { name: 'Ngoại thất (vỏ, lốp, đèn)' });
    expect(within(group).getByLabelText(/Mô tả hư hỏng: Vỏ xe/)).toHaveValue('Móp cửa sau');
    expect(within(group).getAllByText('Đã tải lên')).toHaveLength(4);
  });

  it('sửa một nhóm rồi lưu lại: giữ nguyên mã tệp, không tải lên lại, nhóm khác không mất ảnh', async () => {
    const calls = stubApi((r) => (r.method === 'PUT' ? { body: {} } : server('INSP-L2')(r)));
    renderApp(url('INSP-L2'));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Ngoại thất/ }));
    const group = screen.getByRole('region', { name: 'Ngoại thất (vỏ, lốp, đèn)' });
    await user.type(within(group).getByLabelText(/Mô tả hư hỏng: Vỏ xe/), ' bên phải');
    await user.click(within(group).getByRole('button', { name: 'Lưu nhóm' }));
    expect(await screen.findByText('Nhóm đã lưu: 6/6')).toBeInTheDocument();
    await opsQueue.flush();
    const puts = calls.filter((c) => c.method === 'PUT' && c.path.startsWith('/inspections/INSP-L2'));
    expect(puts.map((c) => c.path)).toEqual(['/inspections/INSP-L2/sections/NGOAI_THAT']);
    expect(puts[0]?.body).toMatchObject({ photoFileIds: photos, items: expect.arrayContaining([{ code: 'VO', condition: 'DAMAGED', note: 'Móp cửa sau bên phải', photoFileIds: photos }]) });
    expect(calls.some((c) => c.path === '/uploads')).toBe(false);
  });

  it('bản nháp đã có dữ liệu được ưu tiên, không đọc đè từ máy chủ', async () => {
    const draft = emptyDraft();
    draft.started = true;
    draft.sections.ODO.odo = '999';
    await opsDrafts.save('inspection:INSP-L3', draft);
    stubApi(server('INSP-L3'));
    renderApp(url('INSP-L3'));
    expect(await screen.findByLabelText('Số km hiện tại')).toHaveValue('999');
    expect(screen.getByText('Nhóm đã lưu: 0/6')).toBeInTheDocument();
  });

  it('bản nháp rỗng không che dữ liệu máy chủ', async () => {
    await opsDrafts.save('inspection:INSP-L4', { ...emptyDraft(), started: true });
    stubApi(server('INSP-L4'));
    renderApp(url('INSP-L4'));
    expect(await screen.findByText('Nhóm đã lưu: 6/6')).toBeInTheDocument();
  });

  it('máy chủ trả 404 thì bắt đầu biên bản rỗng', async () => {
    stubApi(() => undefined);
    renderApp(url('INSP-L5'));
    expect(await screen.findByText('Nhóm đã lưu: 0/6')).toBeInTheDocument();
  });

  it('mất mạng với biên bản có thể đã có dữ liệu: báo lỗi, không hiện biểu mẫu, không xếp lệnh tạo', async () => {
    stubApi(offline);
    renderApp(url('INSP-L6'));
    expect(await screen.findByText(/Chưa tải được biên bản/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Số km hiện tại')).not.toBeInTheDocument();
    expect((await opsQueue.commands()).filter((c) => c.recordKey === 'INSP-L6')).toHaveLength(0);
  });

  it('mất mạng với biên bản do máy này tạo: mở lại vẫn lập được', async () => {
    await opsDrafts.save('inspection:INSP-L7', { ...emptyDraft(), started: true, edited: false, origin: 'new' });
    stubApi(offline);
    renderApp(url('INSP-L7'));
    expect(await screen.findByLabelText('Số km hiện tại')).toBeInTheDocument();
  });

  it('mã vừa sinh (biên bản mới): lập được ngay khi mất mạng, không hỏi máy chủ', async () => {
    const calls = stubApi(offline);
    renderApp({ pathname: '/bien-ban/INSP-L9', search: '?don=DT-1&loai=HANDOVER', state: { fresh: true } } as unknown as string);
    expect(await screen.findByLabelText('Số km hiện tại')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'GET' && c.path === '/inspections/INSP-L9')).toBe(false);
  });

  it('biên bản đã gửi thì không hiện biểu mẫu mà dẫn sang bước khách xác nhận', async () => {
    stubApi(server('INSP-L8', 'RECORDED'));
    renderApp(url('INSP-L8'));
    expect(await screen.findByRole('button', { name: 'Sang khách xác nhận' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText('Số km hiện tại')).not.toBeInTheDocument());
  });
});
