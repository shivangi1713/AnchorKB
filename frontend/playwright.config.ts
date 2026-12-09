import { defineConfig } from '@playwright/test'

const { ANCHORKB_BROWSER_URL: baseURL, ANCHORKB_BROWSER_OUTPUT: outputDir } = process.env
if (!baseURL || !outputDir) throw new Error('Start Playwright through scripts/verify_browser.py')

export default defineConfig({
  testDir: './e2e',
  outputDir,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: 'line',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 900 },
    actionTimeout: 15_000,
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
})
