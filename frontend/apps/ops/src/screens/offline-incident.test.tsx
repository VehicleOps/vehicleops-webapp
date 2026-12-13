import 'fake-indexeddb/auto';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindOpsUser, opsQueue } from '../offline';
import { clearApiCache } from '../pwa';
import { makeOrder, renderApp, stubApi } from '../test-utils';

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const c of await opsQueue.commands()) await opsQueue.discard(c.id);
});

function setOnline(value: boolean) {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);
}

describe('TN-16 ngoại tuyến', () => {
  it('mất mạng: lưu lệnh ghi nhận sự cố vào hàng đợi kèm ảnh, tạm giữ xe bị tắt', async () => {
    setOnline(false);
    const calls = stubApi(() => undefined);
    renderApp('/su-co/moi?xe=V-1');
    const user = userEvent.setup();
    expect(await screen.findByText(/Đang ngoại tuyến. Sự cố và ảnh sẽ được lưu trên máy/)).toBeInTheDocument();
    expect(screen.getByLabelText('Tạm giữ xe (cần kết nối mạng)')).toBeDisabled();
    await user.type(screen.getByLabelText(/Mô tả/), 'Trầy cản trước');
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText('Đã lưu, chờ đồng bộ')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu, gửi khi có mạng' }));
    expect(await screen.findByText('Đã lưu sự cố trên máy, chờ đồng bộ.')).toBeInTheDocument();
    const queued = await opsQueue.commands();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ method: 'POST', path: '/incidents' });
    expect(queued[0]?.body).toMatchObject({ type: 'DAMAGE', vehicleId: 'V-1', description: 'Trầy cản trước' });
    expect((queued[0]?.body as { photoFileIds: unknown[] }).photoFileIds).toHaveLength(1);
    expect(calls.some((c) => c.path === '/incidents')).toBe(false);
  });

  it('có mạng lại: đồng bộ tải ảnh trước rồi gửi lệnh với Idempotency-Key', async () => {
    setOnline(false);
    const calls = stubApi((r) => {
      if (r.path === '/uploads') return { status: 201, body: { fileId: 'F-1', uploadUrl: 'https://files.example/up', method: 'PUT', headers: {} } };
      if (r.path === '/incidents' && r.method === 'POST') return { status: 201, body: { id: 'SC-1' } };
      return undefined;
    });
    renderApp('/su-co/moi?xe=V-1');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Mô tả/), 'Trầy cản trước');
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    await user.click(await screen.findByRole('button', { name: 'Lưu, gửi khi có mạng' }));
    await screen.findByText('Đã lưu sự cố trên máy, chờ đồng bộ.');
    setOnline(true);
    await act(async () => { await opsQueue.flush(); });
    await waitFor(() => expect(calls.some((c) => c.path === '/incidents')).toBe(true));
    expect(calls.findIndex((c) => c.path === '/uploads')).toBeLessThan(calls.findIndex((c) => c.path === '/incidents'));
    const post = calls.find((c) => c.path === '/incidents');
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(post?.body).toMatchObject({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), photoFileIds: ['F-1'] });
    expect(await opsQueue.commands()).toHaveLength(0);
  });
});

describe('Kho ngoại tuyến theo tài khoản', () => {
  it('đổi tài khoản thì thấy hàng đợi riêng của tài khoản đó', async () => {
    bindOpsUser('NV-A');
    await opsQueue.enqueue({ recordKey: 'r1', path: '/x', body: {} });
    expect(await opsQueue.commands()).toHaveLength(1);
    bindOpsUser('NV-B');
    expect(await opsQueue.commands()).toHaveLength(0);
    bindOpsUser('NV-A');
    const mine = await opsQueue.commands();
    expect(mine).toHaveLength(1);
    for (const c of mine) await opsQueue.discard(c.id);
    bindOpsUser('NV-1');
  });
});

describe('Đọc bản lưu khi ngoại tuyến', () => {
  it('TN-01 và TN-04 ghi giờ dữ liệu khi mất mạng; Hủy đơn bị tắt kèm lý do', async () => {
    setOnline(false);
    stubApi((r) => {
      if (r.path === '/work-queue') return { body: { date: '2026-12-06', branchIds: ['CN-Q1'], pickups: [{ rentalOrderId: 'DT-1', status: 'CONFIRMED', pickupAt: '2099-12-10T08:00:00+07:00', returnAt: '2099-12-12T08:00:00+07:00', vehicleId: 'V-1' }], returns: [], overdue: [], readinessChecks: [], incidentsToVerify: [], maintenanceOrders: [], incidentActions: [] } };
      if (r.path === '/rental-orders/DT-1') return { body: makeOrder({ allowedActions: ['cancel'] }) };
      return undefined;
    });
    const view = renderApp('/viec-hom-nay');
    expect(await screen.findByText(/Đang ngoại tuyến. Dữ liệu lúc \d{2}:\d{2}/)).toBeInTheDocument();
    view.unmount();
    renderApp('/don/DT-1');
    expect(await screen.findByText(/Đang ngoại tuyến. Dữ liệu lúc/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hủy đơn (cần mạng)' })).toBeDisabled();
  });
});

describe('clearApiCache', () => {
  it('xóa kho cache dữ liệu tham chiếu', async () => {
    const del = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', { delete: del });
    await clearApiCache();
    expect(del).toHaveBeenCalledWith('ops-api');
  });
});
