import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    server: {
      port: 5175,
      // Gọi /api/v1 cùng origin khi phát triển; trỏ tới demo-api hoặc back-end qua VITE_API_PROXY_TARGET.
      proxy: { '/api': { target: env.VITE_API_PROXY_TARGET || 'http://localhost:3000', changeOrigin: true } },
    },
  };
});
