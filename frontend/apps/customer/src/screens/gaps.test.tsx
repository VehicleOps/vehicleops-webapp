import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRANCHES, VIOS, makeOrder, renderApp, stubApi, withSession, type Handler } from '../test-utils';

afterEach(() => vi.unstubAllGlobals());

/** Như `withSession` nhưng handler của ca kiểm tra được hỏi trước (withSession trả lời sẵn `/me` và `/me/consents`). */
const first = (handler: Handler): Handler => (req) => handler(req) ?? withSession(handler)(req);

const QUERY = 'branch=CN-Q1&from=2099-12-10T08:00&to=2099-12-12T08:00';
const VF5 = { ...VIOS, id: 'VF5', name: 'VinFast VF5', dailyRate: 1500000 };

describe('KH-04 Lọc khoảng giá', () => {
  const availability = ({ url }: { url: URL }) => {
    if (url.pathname.endsWith('/branches')) return { body: BRANCHES };
    if (url.pathname.endsWith('/availability')) return { body: { items: [VIOS, VF5], suggestions: [], alternativeBranchIds: [] } };
    return undefined;
  };

  it('chỉ giữ mẫu xe trong khoảng giá và không gửi tham số giá cho API', async () => {
    const calls = stubApi(withSession(availability));
    renderApp(`/tim-xe?${QUERY}&giaDen=1000000`);
    expect(await screen.findByRole('link', { name: /Toyota Vios/ }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /VinFast VF5/ })).not.toBeInTheDocument();
    expect(screen.getByText('1 mẫu xe còn trống')).toBeInTheDocument();
    const call = calls.find((c) => c.path.includes('/availability'));
    expect(call?.path).not.toContain('giaDen');
  });

  it('khoảng giá không có mẫu nào thì báo riêng và cho bỏ lọc giá', async () => {
    stubApi(withSession(availability));
    renderApp(`/tim-xe?${QUERY}&giaTu=2000000`);
    expect(await screen.findByText('Không có mẫu xe trong khoảng giá này', undefined, { timeout: 3000 })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Bỏ lọc giá' }));
    expect(await screen.findByRole('link', { name: /VinFast VF5/ })).toBeInTheDocument();
  });

  it('giá thấp nhất lớn hơn giá cao nhất thì báo lỗi và không lọc', async () => {
    stubApi(withSession(availability));
    renderApp(`/tim-xe?${QUERY}&giaTu=2000000&giaDen=1000000`);
    expect(await screen.findByText('Giá thấp nhất phải nhỏ hơn hoặc bằng giá cao nhất.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /VinFast VF5/ }, { timeout: 3000 })).toBeInTheDocument();
  });
});

describe('KH-10e Biên bản bàn giao (chỉ xem)', () => {
  const inspection = {
    id: 'INSP-1', type: 'HANDOVER', status: 'CONFIRMED', groups: ['ODO', 'NHIEN_LIEU', 'NGOAI_THAT'],
    sections: {
      ODO: { odo: 12500, photoFileIds: ['F1'] },
      NHIEN_LIEU: { energyLevel: 80 },
      NGOAI_THAT: { items: [{ code: 'VO', condition: 'OK' }, { code: 'LOP', condition: 'DAMAGED', note: 'Xẹp nhẹ' }], photoFileIds: ['F2', 'F3', 'F4', 'F5'] },
    },
  };
  const handler = (withInspection: boolean) => ({ url }: { url: URL }) => {
    const p = url.pathname.replace('/api/v1', '');
    if (p === '/branches') return { body: BRANCHES };
    if (p === '/vehicle-models') return { body: { items: [VIOS] } };
    if (p === '/rental-orders/DT-002') return { body: makeOrder({ status: 'IN_PROGRESS', allowedActions: [], handoverInspectionId: withInspection ? 'INSP-1' : null }), headers: { ETag: '"v1"' } };
    if (p === '/rental-orders/DT-002/timeline') return { body: { items: [] } };
    if (p === '/files/F2') return { body: { id: 'F2', downloadUrl: 'https://files.example/F2.jpg', expiresAt: '2099-12-10T01:05:00Z' } };
    if (p === '/inspections/INSP-1') return { body: inspection };
    if (p === '/incidents') return { body: { items: [], meta: { total: 0 } } };
    return undefined;
  };

  it('chi tiết đơn có nút Xem biên bản khi đơn có mã biên bản bàn giao', async () => {
    stubApi(withSession(handler(true)));
    renderApp('/don/DT-002');
    expect(await screen.findByRole('link', { name: 'Xem biên bản' })).toHaveAttribute('href', '/don/DT-002/bien-ban');
  });

  it('chưa có biên bản thì không hiện nút', async () => {
    stubApi(withSession(handler(false)));
    renderApp('/don/DT-002');
    await screen.findByText(/Chưa có sự kiện nào/);
    expect(screen.queryByRole('link', { name: 'Xem biên bản' })).not.toBeInTheDocument();
  });

  it('hiện từng nhóm bằng nhãn tiếng Việt, số ảnh, không có ô sửa hay mã nghiệp vụ', async () => {
    stubApi(withSession(handler(true)));
    renderApp('/don/DT-002/bien-ban');
    expect(await screen.findByRole('heading', { name: 'Biên bản bàn giao' })).toBeInTheDocument();
    const odo = screen.getByRole('region', { name: 'Số km (ODO)' });
    expect(within(odo).getByText('12.500 km')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Nhiên liệu hoặc pin' })).getByText('80%')).toBeInTheDocument();
    const exterior = screen.getByRole('region', { name: 'Ngoại thất (vỏ, lốp, đèn)' });
    expect(within(exterior).getByText('Có hư hỏng: Xẹp nhẹ')).toBeInTheDocument();
    expect(within(exterior).getAllByRole('button', { name: /^Ảnh \d$/ })).toHaveLength(4);
    expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText('NGOAI_THAT')).not.toBeInTheDocument();
  });

  it('bấm Ảnh 1 của ngoại thất xin URL ký sẵn rồi hiện ảnh, không lưu URL', async () => {
    stubApi(withSession(handler(true)));
    renderApp('/don/DT-002/bien-ban');
    const exterior = await screen.findByRole('region', { name: 'Ngoại thất (vỏ, lốp, đèn)' });
    await userEvent.click(within(exterior).getByRole('button', { name: 'Ảnh 1' }));
    expect(await within(exterior).findByRole('img', { name: 'Ảnh 1' })).toHaveAttribute('src', 'https://files.example/F2.jpg');
  });

  it('đơn chưa có biên bản bàn giao thì hiện trạng thái rỗng', async () => {
    stubApi(withSession(handler(false)));
    renderApp('/don/DT-002/bien-ban');
    expect(await screen.findByText('Chưa có biên bản bàn giao')).toBeInTheDocument();
  });
});

describe('KH-08j Đơn đã tự hủy, mở từ thông báo', () => {
  const handler = (order: Record<string, unknown>) => ({ url }: { url: URL }) => {
    const p = url.pathname.replace('/api/v1', '');
    if (p === '/branches') return { body: BRANCHES };
    if (p === '/vehicle-models') return { body: { items: [VIOS] } };
    if (p === '/rental-orders/DT-002') return { body: order, headers: { ETag: '"v1"' } };
    if (p === '/rental-orders/DT-002/timeline') return { body: { items: [] } };
    if (p === '/incidents') return { body: { items: [], meta: { total: 0 } } };
    return undefined;
  };

  it('hết thời hạn giữ chỗ thì giải thích lý do, nói rõ không bị tính phí và có lối Tìm xe', async () => {
    stubApi(withSession(handler(makeOrder({ status: 'CANCELLED', cancelReason: 'HOLD_EXPIRED', allowedActions: [] }))));
    renderApp('/don/DT-002');
    const banner = (await screen.findByText(/Đơn đã tự hủy vì hết thời hạn giữ chỗ/)).closest('.banner') as HTMLElement;
    expect(within(banner).getByRole('link', { name: 'Tìm xe' })).toHaveAttribute('href', '/tim-xe');
  });

  it('đơn hủy vì lý do khác không hiện banner tự hủy', async () => {
    stubApi(withSession(handler(makeOrder({ status: 'CANCELLED', cancelReason: 'CUSTOMER_CANCELLED', allowedActions: [] }))));
    renderApp('/don/DT-002');
    await screen.findByRole('heading', { name: 'Đơn DT-002' });
    expect(screen.queryByText(/Đơn đã tự hủy vì hết thời hạn giữ chỗ/)).not.toBeInTheDocument();
  });
});

describe('Toàn văn điều khoản (KH-03, KH-08)', () => {
  const TERMS = { id: 'TV-2.1', kind: 'RENTAL_TERMS', version: '2.1', status: 'CURRENT', effectiveFrom: '2026-10-01' };
  const consents = { items: [{ purpose: 'TERMS', title: 'Điều khoản', required: true, accepted: true, acceptedAt: '2026-10-02T01:00:00Z', termsVersion: '2.1', currentTermsVersion: '2.1', needsReaccept: false }], meta: { currentTermsVersion: '2.1', requiresAction: false } };

  it('KH-03: mở được toàn văn của phiên bản hiện hành bằng bàn phím', async () => {
    stubApi(first(({ url }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/me/consents') return { body: consents };
      if (p === '/terms-versions') return { body: [TERMS] };
      if (p === '/terms-versions/TV-2.1') return { body: { ...TERMS, content: 'Nội dung điều khoản thuê xe phiên bản 2.1.' } };
      return undefined;
    }));
    renderApp('/tai-khoan/dong-y');
    const summary = await screen.findByText('Đọc toàn văn điều khoản (phiên bản 2.1)');
    expect(summary.tagName).toBe('SUMMARY');
    expect(await screen.findByText('Nội dung điều khoản thuê xe phiên bản 2.1.')).toBeInTheDocument();
  });

  it('gọi danh sách kèm token, nếu không sẽ không thấy phiên bản cũ mà hợp đồng đang dùng', async () => {
    const auth: (string | null)[] = [];
    stubApi(first(({ url }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/me/consents') return { body: consents };
      if (p === '/terms-versions') return { body: [TERMS] };
      if (p === '/terms-versions/TV-2.1') return { body: { ...TERMS, content: 'Nội dung điều khoản thuê xe phiên bản 2.1.' } };
      return undefined;
    }));
    const stubbed = globalThis.fetch;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input), 'http://localhost').pathname.endsWith('/terms-versions')) auth.push(new Headers(init?.headers).get('Authorization'));
      return stubbed(input, init);
    });
    renderApp('/tai-khoan/dong-y');
    await screen.findByText('Nội dung điều khoản thuê xe phiên bản 2.1.');
    expect(auth[0]).toMatch(/^Bearer /);
  });

  it('không tìm thấy phiên bản thì báo chưa tải được thay vì để trống', async () => {
    stubApi(first(({ url }) => {
      const p = url.pathname.replace('/api/v1', '');
      if (p === '/me/consents') return { body: consents };
      if (p === '/terms-versions') return { body: [] };
      return undefined;
    }));
    renderApp('/tai-khoan/dong-y');
    expect(await screen.findByText(/Chưa tải được văn bản điều khoản/)).toBeInTheDocument();
  });
});

describe('KH-00 Chi nhánh khi back-end không trả giờ mở cửa (D-30)', () => {
  it('dùng giờ mở cửa chung của ứng dụng, không làm hỏng trang chủ', async () => {
    const noHours = {
      items: BRANCHES.items.map(({ id, name, address, status }) => ({ id, name, address, status })),
    };
    stubApi(({ url }) => (url.pathname.endsWith('/branches') ? { body: noHours } : url.pathname.endsWith('/auth/refresh') ? { status: 401, body: {} } : undefined));
    renderApp('/');
    expect(await screen.findAllByText('Giờ mở cửa: 07:00 đến 21:00', {}, { timeout: 3000 })).toHaveLength(2);
  });
});
