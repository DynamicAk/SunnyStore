import { defineConfig, devices } from '@playwright/test';
const port = 4175;
const baseURL = 'http://127.0.0.1:' + port;
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', baseURL },
  webServer: {
    command: 'node scripts/demo.mjs --built',
    url: baseURL,
    env: { SUNNY_DEMO_PORT: String(port) },
    reuseExistingServer: false,
  },
});
