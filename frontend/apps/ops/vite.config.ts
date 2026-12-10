import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      react(),
      // PWA cho Tác nghiệp (Mục 11.4): cache vỏ ứng dụng; dữ liệu tham chiếu (việc hôm nay, đơn, xe) đọc từ mạng trước,
      // mất mạng thì lấy bản lưu gần nhất. Chỉ GET; lệnh ghi đi qua hàng đợi IndexedDB, không qua service worker.
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false, // đăng ký thủ công ở main.tsx, không cần gói workbox-window
        manifest: {
          name: 'VehicleOps · Tác nghiệp',
          short_name: 'Tác nghiệp',
          lang: 'vi',
          start_url: '/ca',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#f6f7f5',
          theme_color: '#0f5c4d',
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: ({ url, request }) =>
                request.method === 'GET' &&
                /^\/api\/v1\/(work-queue|rental-orders|vehicles|shift-handovers|incidents|maintenance-orders|branches)/.test(url.pathname),
              handler: 'NetworkFirst',
              options: { cacheName: 'ops-api', networkTimeoutSeconds: 4, expiration: { maxEntries: 100, maxAgeSeconds: 24 * 3600 } },
            },
          ],
        },
      }),
    ],
    server: {
      port: 5172,
      // Gọi /api/v1 cùng origin khi phát triển; trỏ tới demo-api hoặc back-end qua VITE_API_PROXY_TARGET.
      proxy: { '/api': { target: env.VITE_API_PROXY_TARGET || 'http://localhost:3000', changeOrigin: true } },
    },
  };
});
