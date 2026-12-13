import { test, expect, type Page } from '@playwright/test'
import { daysAgoIso, employee, entry, isoOf, makeState } from '../helpers/state.ts'
import { fieldByLabel, gotoTab, seedRaw, seedState, STORAGE_KEY } from './helpers/seed.ts'

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  return errors
}

test('first run shows the empty state with an Add employee call to action', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto('/')
  await expect(page.getByText('No employees yet')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add employee' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a garbage localStorage value boots to a usable empty notebook', async ({ page }) => {
  const errors = watchErrors(page)
  await seedRaw(page, STORAGE_KEY, 'not json {{{')
  await page.goto('/')
  await expect(page.getByText('No employees yet')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add employee' })).toBeVisible()
  expect(errors).toEqual([])
})

test('valid JSON of the wrong shape boots to a usable empty notebook', async ({ page }) => {
  const errors = watchErrors(page)
  await seedRaw(page, STORAGE_KEY, JSON.stringify({ futureField: 123, settings: null }))
  await page.goto('/')
  await expect(page.getByText('No employees yet')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add employee' })).toBeVisible()
  await expect(errors).toEqual([])
})

test('an old-shape save migrates: people and time intact, new settings defaulted', async ({ page }) => {
  const errors = watchErrors(page)
  // A save from before biz/autoOut/remindAt existed: those keys are simply absent.
  const oldState = {
    settings: {
      dayHours: 8, rate: 20, otMult: 1.5, payBy: 'hour', dayRate: 0, extraRate: 0,
      shortDay: 'part', partHour: 'part', currency: 'ILS', lang: 'en', theme: 'system',
      weekStart: 0, dayStart: '08:00', lateGrace: 5, clock: 12, empSort: 'name',
    },
    employees: [{ id: 'e1', name: 'Rami' }],
    entries: [{ id: 'x1', empId: 'e1', date: daysAgoIso(1), hours: 8 }],
    paid: [],
    deleted: [],
  }
  await seedRaw(page, STORAGE_KEY, JSON.stringify(oldState))
  await page.goto('/')

  await gotoTab(page, 'Employees')
  await expect(page.getByRole('button', { name: /Rami/ })).toBeVisible()
  await page.getByRole('button', { name: /Rami/ }).click()
  await expect(page.locator('li.day-line')).toContainText('8h')

  await gotoTab(page, 'Settings')
  await expect(fieldByLabel(page, 'Business name').locator('input')).toHaveValue('')
  await expect(fieldByLabel(page, 'Business phone').locator('input')).toHaveValue('')
  await expect(fieldByLabel(page, 'Auto-close shifts after').locator('input')).toHaveValue('0')
  await expect(fieldByLabel(page, 'Remind about open shifts at').locator('button.time-field')).toContainText('Not set')
  expect(errors).toEqual([])
})

// The fully-formed equivalent of the old shape above, via the shared builders.
test('a seeded state with a today entry shows its hours on the Today screen', async ({ page }) => {
  const errors = watchErrors(page)
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: isoOf(new Date()), hours: 8 })],
  }))
  await page.goto('/')
  await expect(page.locator('li.clock-row').filter({ hasText: 'Rami' })).toContainText('8h today')
  expect(errors).toEqual([])
})
