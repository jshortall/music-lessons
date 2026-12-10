import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: { port: 5174, host: '127.0.0.1' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { include: ['src/**/*.test.js'] },
});
