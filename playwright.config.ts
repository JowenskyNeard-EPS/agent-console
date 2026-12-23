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
        // Every e2e test starts runs from 127.0.0.1, so the per-visitor limits are set high.
        // Several tests leave a run waiting for approval, and each holds an active-run slot for the approval timeout, so the global caps are raised too.
        // No e2e test checks them.
        RATE_LIMIT_RUNS_PER_MINUTE: '100000',
        RATE_LIMIT_RUNS_PER_HOUR: '100000',
        MAX_ACTIVE_RUNS_PER_VISITOR: '1000',
        MAX_OPEN_STREAMS_PER_VISITOR: '1000',
        MAX_ACTIVE_RUNS: '1000',
        MAX_OPEN_STREAMS: '1000',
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
