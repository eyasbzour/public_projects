import { test, expect } from '@playwright/test'
import { employee, makeState } from '../helpers/state.ts'
import { seedState } from './helpers/seed.ts'

// The release the app checks: LATEST_URL in src/lib/update.ts is
// https://api.github.com/repos/<owner>/<repo>/releases/latest, with the repo from package.json.
const LATEST_URL = 'https://api.github.com/repos/eyasbzour/daftar/releases/latest'

// FIXME (app limitation found by this spec, verified by running it un-skipped):
// 1. The banner can never appear on the web build: App.tsx runs checkForUpdate only when
//    Capacitor.isNativePlatform() (APK updates are native-only by design there), so the
//    intercepted GitHub request is never even made in a browser.
// Dismissal itself is kept by src/lib/onDevice.ts and unit-tested in
// tests/unit/lib/onDevice.test.ts; this spec stays fixme only because checkForUpdate is
// native-only and unreachable on web.
test.fixme('a newer release shows the banner, and dismissing it survives a reload', async ({ page }) => {
  await page.route(LATEST_URL, async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        tag_name: 'v9.9.9',
        assets: [{ name: 'daftar-9.9.9.apk', browser_download_url: 'https://example.com/daftar-9.9.9.apk', size: 12345 }],
      }),
    })
  })
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
  }))
  await page.goto('/')

  const banner = page.locator('.update-banner')
  await expect(banner).toContainText('Version 9.9.9 is available')

  await banner.getByRole('button', { name: 'Close' }).click()
  await expect(banner).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.update-banner')).toHaveCount(0)
})
