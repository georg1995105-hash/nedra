import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test',
  outputDir: 'test-results',
  timeout: 60_000,
  expect: { timeout: 12_000 },
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    [process.env.CI ? 'github' : 'list'],
    ['html', { open: 'never' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'ru-RU',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', testMatch: ['**/browser.spec.js','**/contracts.browser.spec.js','**/expansion.browser.spec.js'], use: { browserName: 'chromium' } },
    {
      name: 'webkit',
      testMatch: '**/webkit.spec.js',
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 844 },
        screen: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
  webServer: {
    command: 'node scripts/serve.mjs --port=4173 --dir=dist',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
  },
});
