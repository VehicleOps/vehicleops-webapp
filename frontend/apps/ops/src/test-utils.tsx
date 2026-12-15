import 'fake-indexeddb/auto';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { InternalSessionProvider } from '@vehicleops/internal-auth';
import { vi } from 'vitest';
import { App } from './App';

export const ME = { id: 'NV-1', role: 'NVVH', roles: ['NVVH'], aud: 'internal', displayName: 'Nguyễn Văn', email: null, branchIds: ['CN-Q1'], status: 'ACTIVE', version: 1 };

export interface Req { method: string; path: string; url: URL; body: unknown; headers: Headers }
export type Handler = (r: Req) => { status?: number; body?: unknown; headers?: Record<string, string> } | undefined;

/** Thay `fetch`: phiên nội bộ đã đăng nhập, mọi đường dẫn khác do `handler` quyết định; không có handler trả 404. */
export function stubApi(handler: Handler) {
  const calls: Req[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace('/api/v1', '');
    const req: Req = { method: init?.method ?? 'GET', path, url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined, headers: new Headers(init?.headers) };
    if (url.host !== 'localhost') { calls.push(req); return new Response(null, { status: 200 }); }   // PUT lên kho ảnh
    calls.push(req);
    let out: ReturnType<Handler>;
    if (path === '/auth/refresh') out = { body: { accessToken: 't' } };
    else if (path === '/me') out = { body: ME };
    else if (path === '/branches') out = { body: { items: [{ id: 'CN-Q1', name: 'Chi nhánh Quận 1' }] } };
    else out = handler(req);
    const res = out ?? { status: 404, body: { status: 404, code: 'NOT_FOUND' } };
    const status = res.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(res.body ?? {}), { status, headers: { 'Content-Type': 'application/json', ...res.headers } });
  }));
  return calls;
}

export function renderApp(path: string, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <InternalSessionProvider>
          <App />
        </InternalSessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export function makeOrder(over: Record<string, unknown> = {}) {
  return {
    id: 'DT-1', status: 'CONFIRMED', version: 1, customerId: 'KH-1', channel: 'ONLINE', vehicleModelId: 'VIOS', vehicleId: 'V-1',
    vehicle: { plate: '51A-123.45', modelName: 'Toyota Vios' }, pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1',
    pickupAt: '2099-12-10T08:00:00+07:00', returnAt: '2099-12-12T08:00:00+07:00', returnedAt: null, lateFee: 0,
    priceSnapshot: { dailyRate: 800000, days: 2, rentalAmount: 1600000, depositAmount: 5000000 }, contractAccepted: true,
    deposit: { id: 'DEP-1', status: 'HELD', amount: 5000000, holdbackAmount: 0, debtAmount: 0, refundAmount: 0 },
    allowedActions: ['cancel'], ...over,
  };
}
