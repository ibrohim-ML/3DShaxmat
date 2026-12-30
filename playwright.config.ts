import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 50_000,
  workers: 3,
  fullyParallel: true,
  reporter: 'line',
  use: {
    baseURL: 'http://localhost:5178',
    channel: 'chrome',
    viewport: { width: 1000, height: 640 },
    launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] },
  },
  webServer: { command: 'npm run dev', url: 'http://localhost:5178', reuseExistingServer: true },
});
