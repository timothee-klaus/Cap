import { defineConfig, devices } from '@playwright/test'
const baseURL = process.env.CAP_TEST_BASE_URL ?? 'http://localhost:5173'
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL,
    trace: 'retain-on-failure',
    channel: process.env.CAP_BROWSER_CHANNEL,
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1100 } },
    },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: 'npm run dev -- --host localhost',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
})
