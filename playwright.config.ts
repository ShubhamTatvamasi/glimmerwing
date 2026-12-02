import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 30_000,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4399',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'ASTRO_DEV_BACKGROUND=0 npm run dev -- --host 127.0.0.1 --port 4399 --ignore-lock',
    url: 'http://127.0.0.1:4399/glimmerwing/',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
