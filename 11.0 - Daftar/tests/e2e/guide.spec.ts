import { expect, test } from '@playwright/test'
import { backupJson } from '../../src/lib/backup.ts'
import { employee, makeState } from '../helpers/state.ts'

// a first start, with the opening already seen
test.use({ storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'daftar.opened', value: '1' }] }] } })

test('the guide goes from the pay settings to a first person, their shift and their page', async ({ page }) => {
  await page.goto('/')
  const setup = page.locator('dialog[open]')
  await setup.getByLabel('Hourly rate').fill('35')
  await setup.getByRole('button', { name: 'Next' }).click()

  const note = page.getByRole('complementary')
  await expect(note).toContainText('Tap Add employee')
  await page.getByRole('button', { name: 'Add employee' }).click()
  await page.getByLabel('Name').fill('Rami')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(note).toContainText('when Rami starts work')
  await page.reload() // it carries on where it was
  await page.getByRole('button', { name: 'Clock in' }).click()

  await expect(note).toContainText('The shift is running')
  await page.getByRole('navigation').getByRole('button', { name: 'Employees' }).click()
  await expect(note).toContainText('Tap Rami')
  await page.getByRole('button', { name: /Rami/ }).click()
  await expect(page.getByText('35.00/h')).toBeVisible()
  await note.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('navigation').getByRole('button', { name: 'Calendar' }).click()
  await expect(note).toContainText('Tap today')
  await page.locator('.cal-day.is-today').click()
  await expect(page.locator('dialog[open]')).toContainText('Rami')
  await page.keyboard.press('Escape')
  await expect(note).toContainText('Forgot to clock someone in?')
  await note.getByRole('button', { name: 'Done' }).click()
  await expect(note).toHaveCount(0)

  await page.getByRole('navigation').getByRole('button', { name: 'Today' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Clock out' })).toBeVisible()
  await expect(note).toHaveCount(0)
})

test('someone moving from another phone restores a backup instead, and the guide is over', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Moving from another phone?' }).click()
  const backup = backupJson(makeState({ settings: { rate: 42 }, employees: [employee({ id: 'e1', name: 'Huda' })] }), '1.1.22')
  await page.locator('input[type="file"]').setInputFiles({ name: 'daftar.json', mimeType: 'application/json', buffer: Buffer.from(backup) })
  await page.getByRole('button', { name: 'Restore backup' }).click() // an empty phone has nothing to merge, so it isn't asked
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.getByText('Huda')).toBeVisible()
  await expect(page.getByRole('complementary')).toHaveCount(0)
})

test('the guide can be skipped, and Settings plays it again', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Skip the tour' }).click()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await page.getByRole('navigation').getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Show me around' }).click()
  await expect(page.getByRole('heading', { name: 'Set up your notebook' })).toBeVisible()
})
