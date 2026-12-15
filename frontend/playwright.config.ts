import { defineConfig } from '@playwright/test';

// Chạy E2E với demo-api thật. Dùng Chrome cài sẵn trên máy để khỏi tải trình duyệt.
const apps = [
  { name: 'customer', port: 5171 },
  { name: 'ops', port: 5172 },
  { name: 'admin', port: 5173 },
  { name: 'policy', port: 5174 },
  { name: 'system', port: 5175 },
];

export default defineConfig({
  testDir: 'e2e',
  workers: 1, // demo-api giữ dữ liệu trong bộ nhớ, các ca dùng chung nên chạy tuần tự
  retries: 0,
  timeout: 45_000,
  reporter: [['list']],
  use: { channel: 'chrome', headless: true, trace: 'retain-on-failure' },
  webServer: [
    { command: 'node server.js', cwd: '../demo-api', url: 'http://localhost:3000/api/v1/branches', reuseExistingServer: true },
    ...apps.map((a) => ({
      command: `pnpm --filter @vehicleops/${a.name} dev --mode demo`,
      url: `http://localhost:${a.port}`,
      reuseExistingServer: true,
      timeout: 60_000,
    })),
  ],
});
