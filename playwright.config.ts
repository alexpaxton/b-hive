import { defineConfig, devices } from '@playwright/test';

const port = 4173;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${String(port)}/b-hive/`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      // Newest iPhone descriptor in Playwright 1.65. It runs on WebKit.
      name: 'iPhone 17',
      use: { ...devices['iPhone 17'] },
    },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${String(port)} --strictPort`,
    url: `http://localhost:${String(port)}/b-hive/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
