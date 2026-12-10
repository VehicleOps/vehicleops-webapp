import { defineConfig } from '@playwright/test';

// Kiểm tra PWA của Tác nghiệp trên bản build: service worker không chạy ở chế độ dev.
// Cần `pnpm --filter @vehicleops/ops build` trước khi chạy.
export default defineConfig({
  testDir: 'e2e-pwa',
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: { channel: 'chrome', headless: true, trace: 'retain-on-failure', baseURL: 'http://localhost:5182', serviceWorkers: 'allow' },
  webServer: [
    { command: 'node server.js', cwd: '../demo-api', url: 'http://localhost:3000/api/v1/branches', reuseExistingServer: true },
    { command: 'pnpm --filter @vehicleops/ops exec vite preview --port 5182 --strictPort', url: 'http://localhost:5182', reuseExistingServer: true, timeout: 60_000 },
  ],
});
