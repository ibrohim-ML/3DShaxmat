import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5178, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000, license: { fileName: 'licences.txt' } },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
