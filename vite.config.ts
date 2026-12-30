import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5178, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 3000 },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
