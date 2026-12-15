import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InternalSessionProvider } from '@vehicleops/internal-auth';
import { shouldRetryQuery } from '@vehicleops/api-client';
import '@vehicleops/ui/styles.css';
import './app.css';
import { App } from './App';
import { clearApiCache } from './pwa';

// Đăng ký service worker ở bản build; bản dev không cache để tránh dữ liệu cũ khi phát triển.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);

// TanStack Query mặc định tạm dừng truy vấn và mutation khi `navigator.onLine` là false, nên thao tác lưu ngoại tuyến đứng im
// ở "đang xử lý" và trang chưa từng mở không đọc được bản lưu của service worker. Tác nghiệp phải chạy khi mất mạng (Mục 11.4):
// truy vấn thử một lần qua service worker rồi mới tạm dừng khi hỏng; mutation chạy ngay, thao tác cần mạng sẽ báo lỗi kết nối.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, networkMode: 'offlineFirst', retry: shouldRetryQuery },
    mutations: { networkMode: 'always' },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <InternalSessionProvider onSessionCleared={() => { queryClient.clear(); void clearApiCache(); }}>
          <App />
        </InternalSessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
