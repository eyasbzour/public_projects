import { expect, test } from '@playwright/test'

// a first start, without the guide that follows the opening
test.use({ storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'daftar.guide', value: 'done' }] }] } })

test('the opening plays on the first start only, and a tap skips it', async ({ page }) => {
  await page.goto('/')
  const opening = page.getByRole('button', { name: 'Skip the opening' })
  await opening.click()
  await expect(opening).toHaveCount(0, { timeout: 2000 }) // sooner than it ends by itself
  await page.getByRole('navigation').getByRole('button', { name: 'Settings' }).click()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await expect(opening).toHaveCount(0)
})

test('the opening ends by itself with the name in the header', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Skip the opening' })).toHaveCount(0, { timeout: 10_000 })
  await expect(page.getByRole('img', { name: 'Daftar' })).toBeVisible()
})

test('no opening with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Skip the opening' })).toHaveCount(0)
})
