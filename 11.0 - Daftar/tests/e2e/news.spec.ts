import { expect, test } from '@playwright/test'
import { employee, makeState } from '../helpers/state.ts'
import { fakeAndroid } from './helpers/android.ts'
import { seedState } from './helpers/seed.ts'

// a phone that used Daftar before What's New existed, opening it after the update
test.use({ storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'daftar.opened', value: '1' }] }] } })

test("after an update the app asks once, and What's New steps through each feature", async ({ page }) => {
  await fakeAndroid(page)
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await page.goto('/')
  await expect(page.getByText('Daftar was updated')).toBeVisible()
  await expect(page.getByRole('complementary')).toHaveCount(0) // not new here: no guide
  await page.getByRole('button', { name: "What's new" }).click()

  const news = page.locator('dialog[open]')
  for (const title of ['Clock out from the widget', 'Daftar on your home screen', 'Forgotten shifts close themselves', 'A reminder in the evening', 'Automatic backups']) {
    await expect(news.getByRole('heading', { name: title })).toBeInViewport({ ratio: 0.9 })
    await news.getByRole('button', { name: 'Next' }).click()
  }
  await expect(news.getByRole('heading', { name: 'Your name on reports' })).toBeInViewport({ ratio: 0.9 })
  await news.getByRole('button', { name: 'Done' }).click()
  await expect(news).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('button', { name: 'Clock in' })).toBeVisible()
  await expect(page.getByText('Daftar was updated')).toHaveCount(0)
})
