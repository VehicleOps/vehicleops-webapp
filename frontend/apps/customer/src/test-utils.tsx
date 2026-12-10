import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from './App';
import { SessionProvider } from './session/SessionProvider';

export type Handler = (req: { method: string; url: URL; body: unknown }) => {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
} | undefined;

/** Thay `fetch` bằng bộ giả lập theo đường dẫn. Yêu cầu không có handler trả 404 để lộ lỗi gọi nhầm. */
export function stubApi(handler: Handler) {
  const calls: { method: string; path: string; body: unknown; headers: Headers }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, path: url.pathname.replace('/api/v1', '') + url.search, body, headers: new Headers(init?.headers) });
      const out = handler({ method, url, body }) ?? { status: 404, body: { status: 404, code: 'NOT_FOUND' } };
      const status = out.status ?? 200;
      return new Response(status === 204 ? null : JSON.stringify(out.body ?? {}), {
        status,
        headers: { 'Content-Type': 'application/json', ...out.headers },
      });
    }),
  );
  return calls;
}

export const ME = {
  id: 'KH-1', role: 'CUSTOMER', roles: ['CUSTOMER'], aud: 'customer', displayName: 'Khách hàng 1',
  email: 'kh1@vehicleops.local', phone: '0900000001', branchIds: [], status: 'ACTIVE', version: 1,
};

export function renderApp(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Bao handler của test bằng phiên khách đã đăng nhập: refresh, /me và /me/consents trả sẵn. */
export function withSession(handler: Handler): Handler {
  return (req) => {
    const path = req.url.pathname.replace('/api/v1', '');
    if (path === '/auth/refresh') return { body: { accessToken: 'tok', expiresIn: 900, aud: 'customer' } };
    if (path === '/me') return { body: ME, headers: { ETag: '"v1"' } };
    if (path === '/me/consents') return { body: { items: [], meta: { currentTermsVersion: '2.1', requiresAction: false } } };
    return handler(req);
  };
}

export const BRANCHES = {
  items: [
    { id: 'CN-Q1', name: 'Chi nhánh Quận 1', address: 'Quận 1', openHours: '07:00-21:00', status: 'ACTIVE' },
    { id: 'CN-Q3', name: 'Chi nhánh Quận 3', address: 'Quận 3', openHours: '07:00-21:00', status: 'ACTIVE' },
  ],
};

export const VIOS = {
  id: 'VIOS', name: 'Toyota Vios', type: 'O_TO', seats: 5, fuel: 'XANG', transmission: 'AT', dailyRate: 800000, depositAmount: 5000000,
};

export function makeOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 'DT-002', status: 'CONFIRMED', version: 1, vehicleModelId: 'VIOS', pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1',
    pickupAt: '2099-12-10T08:00:00+07:00', returnAt: '2099-12-12T08:00:00+07:00', returnedAt: null,
    holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), contractAccepted: false, handoverInspectionId: null, returnInspectionId: null, lateFee: 0, reviewed: false, cancelReason: null,
    priceSnapshot: { dailyRate: 800000, days: 2, rentalAmount: 1600000, depositAmount: 5000000 },
    deposit: { id: 'DEP-1', status: 'PENDING', amount: 5000000, holdbackAmount: 0, debtAmount: 0, refundAmount: 0, forfeitAmount: 0, deductedAmount: 0 },
    vehicle: null, allowedActions: ['cancel', 'contract/accept'],
    ...overrides,
  };
}
