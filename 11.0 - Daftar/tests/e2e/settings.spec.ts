import { test, expect } from '@playwright/test'
import { employee, makeState } from '../helpers/state.ts'
import { fieldByLabel, gotoTab, openDialog, pickTime, seedState, storedState } from './helpers/seed.ts'

async function openSettings(page: import('@playwright/test').Page) {
  await page.goto('/')
  await gotoTab(page, 'Settings')
}

test('working day persists across reload', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)
  await fieldByLabel(page, 'Working day').locator('input').fill('7.5')
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Working day').locator('input')).toHaveValue('7.5')
})

test('work start time persists across reload', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)
  await pickTime(page, 'Work starts at', '07:30')
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Work starts at').getByRole('button')).toContainText('7:30')
})

test('grace period persists across reload', async ({ page }) => {
  await seedState(page, makeState({
    settings: { dayStart: '08:00', lateGrace: 5 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
  }))
  await openSettings(page)
  await fieldByLabel(page, 'Grace period').locator('input').fill('15')
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Grace period').locator('input')).toHaveValue('15')
})

test('pay by day then back to hour, with rate and day wage persisting', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20, payBy: 'hour' },
    employees: [employee({ id: 'e1', name: 'Rami' })],
  }))
  await openSettings(page)
  await fieldByLabel(page, 'Pay by').getByRole('radio', { name: 'Day', exact: true }).click()
  await fieldByLabel(page, 'Day wage').locator('input').fill('170')
  await fieldByLabel(page, 'Extra hour pay').locator('input').fill('15')
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Pay by').getByRole('radio', { name: 'Day', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect(fieldByLabel(page, 'Day wage').locator('input')).toHaveValue('170')
  await expect(fieldByLabel(page, 'Extra hour pay').locator('input')).toHaveValue('15')

  // The first option's accessible name absorbs the field label ('Pay by Hour'), so match by text.
  const hourRadio = fieldByLabel(page, 'Pay by').locator('button[role="radio"]').filter({ hasText: /^Hour$/ })
  await hourRadio.click()
  await fieldByLabel(page, 'Hourly rate').locator('input').fill('25')
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Pay by').locator('button[role="radio"]').filter({ hasText: /^Hour$/ })).toHaveAttribute('aria-checked', 'true')
  await expect(fieldByLabel(page, 'Hourly rate').locator('input')).toHaveValue('25')
})

test('currency persists across reload', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)
  await fieldByLabel(page, 'Currency').getByRole('button').click()
  await openDialog(page).getByRole('option', { name: 'USD', exact: true }).click()
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Currency').getByRole('button')).toContainText('USD')
})

test('24-hour clock toggle persists and reformats times', async ({ page }) => {
  await seedState(page, makeState({
    settings: { clock: 12, dayStart: '08:00' },
    employees: [employee({ id: 'e1', name: 'Rami' })],
  }))
  await openSettings(page)
  await fieldByLabel(page, 'Clock').getByRole('radio', { name: '24-hour', exact: true }).click()
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Clock').getByRole('radio', { name: '24-hour', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect(fieldByLabel(page, 'Work starts at').getByRole('button')).toContainText('08:00')
})

test('theme persists across reload', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)
  await fieldByLabel(page, 'Theme').getByRole('radio', { name: 'Dark', exact: true }).click()
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Theme').getByRole('radio', { name: 'Dark', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
})

test('week start persists across reload', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)
  await fieldByLabel(page, 'Week starts on').getByRole('button').click()
  await openDialog(page).getByRole('option', { name: 'Monday', exact: true }).click()
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Week starts on').getByRole('button')).toContainText('Monday')
})

test('business name and phone persist across reload', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)
  await fieldByLabel(page, 'Business name').locator('input').fill('Acme Co')
  await fieldByLabel(page, 'Business phone').locator('input').fill('0599 555 123')
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Business name').locator('input')).toHaveValue('Acme Co')
  await expect(fieldByLabel(page, 'Business phone').locator('input')).toHaveValue('0599 555 123')
})

test('auto-close hours persist across reload', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)
  await fieldByLabel(page, 'Auto-close shifts after').locator('input').fill('12')
  await page.reload()
  await gotoTab(page, 'Settings')
  const input = fieldByLabel(page, 'Auto-close shifts after').locator('input')
  await expect(input).toHaveValue('12')

  // clearing it turns it off, and so does 0
  for (const off of ['', '0']) {
    await input.fill('12')
    await input.fill(off)
    await input.blur()
    await expect(input).toHaveValue('')
    expect((await storedState(page)).settings.autoOutHrs).toBe(0)
  }
})

test('the web version offers no reminder, which only the Android app can post', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)
  await expect(fieldByLabel(page, 'Auto-close shifts after')).toBeVisible()
  await expect(fieldByLabel(page, 'Remind about open shifts at')).toHaveCount(0)
})

test('Arabic switches direction and language, and back', async ({ page }) => {
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await openSettings(page)

  await fieldByLabel(page, 'Language').getByRole('radio', { name: 'العربية', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dir)).toBe('rtl')
  await expect(page.evaluate(() => document.documentElement.lang)).resolves.toBe('ar')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الإعدادات')

  // As with 'Hour' above, the first option's accessible name absorbs the field label.
  await fieldByLabel(page, 'اللغة').locator('button[role="radio"]').filter({ hasText: /^English$/ }).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dir)).toBe('ltr')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings')
})
