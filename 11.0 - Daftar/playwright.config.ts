import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 240_000,
  reporter: 'list',
  use: {
    viewport: { width: 412, height: 860 }, // a phone; desk.spec.ts is the wide window
    baseURL: 'http://127.0.0.1:4173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    // not a first start, and nothing new since: no opening, guide or What's New over the app
    // (opening.spec.ts, guide.spec.ts and news.spec.ts clear this)
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [
      { name: 'daftar.opened', value: '1' }, { name: 'daftar.guide', value: 'done' }, { name: 'daftar.newsSeen', value: '99.0.0' },
    ] }] },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --host 127.0.0.1 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
})
