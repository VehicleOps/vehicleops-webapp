import 'fake-indexeddb/auto';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GROUPS, emptyDraft } from '../inspection';
import type { InspectionDraft } from '../inspection';
import { opsDrafts } from '../offline';
import { makeOrder, renderApp, stubApi } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

const ticket = { fileId: 'F-9', uploadUrl: 'http://store.test/x', method: 'PUT', headers: {} };
const png = () => new File(['x'], 'a.png', { type: 'image/png' });

function fullDraft(): InspectionDraft {
  const d = emptyDraft();
  d.started = true;
  for (const g of GROUPS) {
    const s = d.sections[g];
    s.saved = true;
    if (g === 'ODO') { s.odo = '1200'; s.photos = [{ ref: { $upload: 'u0' }, name: 'odo.png' }]; }
    if (g === 'NHIEN_LIEU') s.energy = '80';
    if (g === 'NGOAI_THAT') s.photos = [1, 2, 3, 4].map((n) => ({ ref: { $upload: `u${n}` }, name: `p${n}.png` }));
  }
  return d;
}

describe('TN-12 Biên bản kiểm tra', () => {
  it('nút Lưu nhóm tắt cho đến khi đủ số km và ảnh; lưu xong nhóm hiện Đã lưu và bản nháp còn khi mở lại (e)', async () => {
    stubApi(() => undefined);
    const { unmount } = renderApp('/bien-ban/INSP-T1?don=DT-1&loai=HANDOVER');
    const user = userEvent.setup();
    const odo = await screen.findByLabelText('Số km hiện tại');
    const odoGroup = screen.getByRole('region', { name: 'Số km (ODO)' });
    const save = within(odoGroup).getByRole('button', { name: 'Lưu nhóm' });
    expect(save).toBeDisabled();
    await user.type(odo, '1200');
    expect(within(odoGroup).getAllByText('Cần ít nhất 1 ảnh').length).toBeGreaterThan(0);
    await user.upload(within(odoGroup).getByLabelText('Chọn ảnh: Ảnh đồng hồ'), png());
    expect(await within(odoGroup).findByText('Đã lưu, chờ đồng bộ')).toBeInTheDocument();
    await user.click(within(odoGroup).getByRole('button', { name: 'Lưu nhóm' }));
    expect(await screen.findByText('Nhóm đã lưu: 1/6')).toBeInTheDocument();
    unmount();

    renderApp('/bien-ban/INSP-T1?don=DT-1&loai=HANDOVER');
    expect(await screen.findByText('Đã khôi phục bản nháp biên bản đang lập dở.')).toBeInTheDocument();
    expect(screen.getByText('Nhóm đã lưu: 1/6')).toBeInTheDocument();
  });

  it('mục hư hỏng bắt buộc ghi chú', async () => {
    stubApi(() => undefined);
    renderApp('/bien-ban/INSP-T2?don=DT-1&loai=HANDOVER');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Ngoại thất/ }));
    const group = screen.getByRole('region', { name: 'Ngoại thất (vỏ, lốp, đèn)' });
    await user.click(within(group).getByRole('group', { name: 'Vỏ xe' }).querySelectorAll('button')[1] as HTMLElement);
    expect(within(group).getAllByText('Cần ít nhất 4 ảnh').length).toBeGreaterThan(0);
    await user.type(within(group).getByLabelText(/Mô tả hư hỏng: Vỏ xe/), 'Trầy cản trước');
    expect(within(group).getByRole('button', { name: 'Lưu nhóm' })).toBeDisabled();
  });

  it('đủ sáu nhóm thì Hoàn tất đồng bộ, gửi biên bản kèm If-Match rồi sang màn khách xác nhận', async () => {
    await opsDrafts.save('inspection:INSP-T3', fullDraft());
    const calls = stubApi(({ path, method }) => {
      if (path === '/inspections/INSP-T3' && method === 'GET') return { body: { id: 'INSP-T3', type: 'HANDOVER', status: 'IN_PROGRESS', groups: [], sections: {}, objection: null }, headers: { ETag: '"i1"' } };
      if (path === '/inspections/INSP-T3/submit') return { body: {} };
      return undefined;
    });
    renderApp('/bien-ban/INSP-T3?don=DT-1&loai=HANDOVER');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Hoàn tất, chuyển khách xác nhận' }, { timeout: 4000 }));
    expect(await screen.findByRole('heading', { name: 'Khách xác nhận biên bản bàn giao' }, { timeout: 4000 })).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/submit'))?.headers.get('If-Match')).toBe('"i1"');
    expect(await opsDrafts.load('inspection:INSP-T3')).toBeUndefined();
  });
});

describe('TN-03 Khách xác nhận biên bản', () => {
  const view = (over: Record<string, unknown> = {}) => ({
    id: 'INSP-C', type: 'HANDOVER', status: 'RECORDED', groups: [...GROUPS], objection: null,
    sections: { ODO: { odo: 1200, photoFileIds: ['F-1'], items: [{ code: 'OVERALL', condition: 'OK' }] } }, ...over,
  });

  it('xem ảnh theo yêu cầu, đóng và mở lại lấy đường dẫn mới', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/inspections/INSP-C') return { body: view() };
      if (path === '/files/F-1') return { body: { downloadUrl: 'https://store.test/anh' } };
      return undefined;
    });
    renderApp('/bien-ban/INSP-C/xac-nhan?don=DT-1&loai=HANDOVER');
    const user = userEvent.setup();
    expect(await screen.findByText('Tình trạng chung')).toBeInTheDocument();
    const photo = screen.getByRole('button', { name: /Xem ảnh 1/ });
    expect(calls.some((r) => r.path === '/files/F-1')).toBe(false);
    await user.click(photo);
    expect(await screen.findByRole('img', { name: /Ảnh 1/ })).toHaveAttribute('src', 'https://store.test/anh');
    await user.click(screen.getByRole('button', { name: 'Đóng ảnh' }));
    expect(screen.queryByRole('img', { name: /Ảnh 1/ })).toBeNull();
    await user.click(photo);
    await waitFor(() => expect(calls.filter((r) => r.path === '/files/F-1')).toHaveLength(2));
  });

  it('chỉ bật nút chốt khi đã ký và đánh dấu đã xem; chữ ký tải lên rồi gửi kèm lệnh xác nhận', async () => {
    HTMLCanvasElement.prototype.toBlob = (cb) => cb(new Blob(['sig'], { type: 'image/png' }));
    const calls = stubApi(({ path }) => {
      if (path === '/inspections/INSP-C') return { body: view(), headers: { ETag: '"c1"' } };
      if (path === '/uploads') return { status: 201, body: ticket };
      if (path === '/inspections/INSP-C/confirm') return { body: {} };
      return undefined;
    });
    renderApp('/bien-ban/INSP-C/xac-nhan?don=DT-1&loai=HANDOVER');
    const user = userEvent.setup();
    const confirm = await screen.findByRole('button', { name: 'Đồng ý, chốt biên bản' });
    expect(confirm).toBeDisabled();
    await user.click(screen.getByLabelText('Tôi đã xem toàn bộ biên bản và ảnh'));
    expect(confirm).toBeDisabled();
    const canvas = screen.getByRole('img', { name: 'Chữ ký của khách' });
    fireEvent.pointerDown(canvas);
    fireEvent.pointerMove(canvas);
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(await screen.findByText(/Đã bàn giao xe/)).toBeInTheDocument();
    const call = calls.find((c) => c.path.endsWith('/confirm'));
    expect(call?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(call?.body).toEqual({ customerAcknowledged: true, customerSignatureFileId: 'F-9' });
    expect(call?.headers.get('If-Match')).toBe('"c1"');
    expect(calls.find((c) => c.path === '/uploads')?.body).toMatchObject({ purpose: 'SIGNATURE' });
  });

  it('không đồng ý bắt buộc lý do, rồi chọn chỉnh lại hoặc báo quản lý', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/inspections/INSP-C') return { body: view(), headers: { ETag: '"c1"' } };
      if (path === '/inspections/INSP-C/dispute') return { body: {} };
      if (path === '/inspections/INSP-C/escalate') return { body: {} };
      return undefined;
    });
    renderApp('/bien-ban/INSP-C/xac-nhan?don=DT-1&loai=HANDOVER');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Không đồng ý' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Ghi nhận không đồng ý' }));
    expect(calls.some((c) => c.path.endsWith('/dispute'))).toBe(false);
    await user.type(within(dialog).getByLabelText(/Lý do không đồng ý/), 'Vết xước chưa ghi');
    await user.click(within(dialog).getByRole('button', { name: 'Ghi nhận không đồng ý' }));
    expect(await screen.findByText(/Khách không đồng ý biên bản/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chỉnh lại biên bản' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Báo quản lý' }));
    expect(await screen.findByText(/Đã báo quản lý/)).toBeInTheDocument();
  });

  it('nhận lại: có bảng so sánh với biên bản bàn giao', async () => {
    stubApi(({ path }) => {
      if (path === '/inspections/INSP-R') return { body: view({ id: 'INSP-R', type: 'RETURN' }), headers: { ETag: '"r1"' } };
      if (path === '/inspections/INSP-R/diff') return { body: { differences: [{ group: 'NGOAI_THAT', code: 'VO', before: 'OK', after: 'DAMAGED', note: null }], odoDelta: 120 } };
      return undefined;
    });
    renderApp('/bien-ban/INSP-R/xac-nhan?don=DT-1&loai=RETURN');
    const section = await screen.findByRole('region', { name: 'So sánh với biên bản bàn giao' });
    expect(await within(section).findByText('Hư hỏng')).toBeInTheDocument();
    expect(within(section).getByText('Bình thường')).toBeInTheDocument();
  });
});

describe('TN-06 Giấy tờ', () => {
  it('chặn nút Tiếp cho đến khi đủ ảnh, hạn GPLX và danh sách kiểm; lưu hai giấy tờ rồi sang lập biên bản', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder(), headers: { ETag: '"v1"' } };
      if (path === '/uploads') return { status: 201, body: ticket };
      if (path.endsWith('/identity-documents')) return { status: 201, body: { documentsVerified: true } };
      return undefined;
    });
    renderApp('/don/DT-1/giao-xe/giay-to');
    const user = userEvent.setup();
    const next = await screen.findByRole('button', { name: 'Tiếp: lập biên bản' });
    expect(next).toBeDisabled();
    await user.upload(screen.getByLabelText('Chọn ảnh: CCCD, mặt trước'), png());
    await user.upload(screen.getByLabelText('Chọn ảnh: GPLX, mặt trước'), png());
    await user.type(screen.getByLabelText(/Số CCCD/), '079204001234');
    await user.type(screen.getByLabelText(/Số GPLX/), '790123456789');
    await user.selectOptions(screen.getByLabelText(/Hạng GPLX/), 'B');
    await user.click(screen.getByLabelText('CCCD khớp với người nhận xe'));
    expect(next).toBeDisabled();
    await user.type(screen.getByLabelText(/Hạn GPLX/), '2099-01-01');
    await waitFor(() => expect(next).toBeEnabled());
    await user.click(next);
    expect(await screen.findByRole('heading', { name: 'Biên bản bàn giao' })).toBeInTheDocument();
    const docs = calls.filter((c) => c.path.endsWith('/identity-documents'));
    expect(docs.map((d) => (d.body as { type: string }).type)).toEqual(['CCCD', 'GPLX']);
    expect(docs[0]?.path).toBe('/customer-accounts/KH-1/identity-documents');
    expect(docs[1]?.body).toMatchObject({ docNumber: '790123456789', licenseClass: 'B', identityMatch: true, rentalOrderId: 'DT-1' });
  });

  it('hồ sơ chưa có ngày sinh thì hiện ô ngày sinh; hạng mô tô không cần hạn GPLX', async () => {
    const calls = stubApi(({ path }) => {
      if (path === '/rental-orders/DT-1') return { body: makeOrder(), headers: { ETag: '"v1"' } };
      if (path === '/uploads') return { status: 201, body: ticket };
      if (path.endsWith('/identity-documents')) return { status: 400, body: { code: 'VALIDATION_ERROR', errors: [{ field: 'dateOfBirth', code: 'REQUIRED' }] } };
      return undefined;
    });
    renderApp('/don/DT-1/giao-xe/giay-to');
    const user = userEvent.setup();
    const next = await screen.findByRole('button', { name: 'Tiếp: lập biên bản' });
    await user.upload(screen.getByLabelText('Chọn ảnh: CCCD, mặt trước'), png());
    await user.upload(screen.getByLabelText('Chọn ảnh: GPLX, mặt trước'), png());
    await user.type(screen.getByLabelText(/Số CCCD/), '079204001234');
    await user.type(screen.getByLabelText(/Số GPLX/), '790123456789');
    await user.selectOptions(screen.getByLabelText(/Hạng GPLX/), 'A1');
    await user.click(screen.getByLabelText('CCCD khớp với người nhận xe'));
    await waitFor(() => expect(next).toBeEnabled());
    await user.click(next);
    await user.type(await screen.findByLabelText(/Ngày sinh/), '2000-05-01');
    await user.click(next);
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith('/identity-documents'))).toHaveLength(2));
    expect(calls.filter((c) => c.path.endsWith('/identity-documents'))[1]?.body).toMatchObject({ dateOfBirth: '2000-05-01' });
  });

  it('b: giấy tờ không đạt thì chặn tiếp, có Chụp lại và Hủy đơn', async () => {
    stubApi(({ path }) => (path === '/rental-orders/DT-1' ? { body: makeOrder(), headers: { ETag: '"v1"' } } : undefined));
    renderApp('/don/DT-1/giao-xe/giay-to');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Giấy tờ không đạt' }));
    expect(screen.getByText(/Chụp lại giấy tờ hoặc hủy đơn/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp: lập biên bản' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Chụp lại' }));
    expect(screen.queryByText(/Chụp lại giấy tờ hoặc hủy đơn/)).not.toBeInTheDocument();
  });
});
