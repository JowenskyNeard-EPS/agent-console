import { defineConfig } from '@playwright/test';

const apiUrl = 'http://127.0.0.1:8788';
const webUrl = 'http://127.0.0.1:4174';

export default defineConfig({
  testDir: 'e2e',
  retries: 0,
  forbidOnly: !!process.env.CI,
  ...(process.env.CI ? {} : { workers: 1 }),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: webUrl,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: [
    {
      command: 'node api/dist/server.js',
      url: `${apiUrl}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        PORT: '8788',
        HOST: '127.0.0.1',
        DATABASE_PATH: 'test-results/e2e-events.sqlite',
        SCRIPT_STEP_DELAY_MS: '20',
      },
    },
    {
      command: 'npm run preview -w @console/web -- --port 4174 --strictPort',
      url: webUrl,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        API_URL: apiUrl,
      },
    },
  ],
});
