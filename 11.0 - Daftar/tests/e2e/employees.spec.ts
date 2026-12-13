import { test, expect } from '@playwright/test'
import { daysAgoIso, employee, entry, isoOf, makeState } from '../helpers/state.ts'
import { fieldByLabel, gotoTab, seedState } from './helpers/seed.ts'

const names = (page: import('@playwright/test').Page) => page.locator('button.emp-row .emp-name')
const search = (page: import('@playwright/test').Page) => page.getByPlaceholder('Search employees')

test('search filters by name fragment', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Amal' }), employee({ id: 'e2', name: 'Rami' }), employee({ id: 'e3', name: 'Zaid' })],
  }))
  await page.goto('/')
  await gotoTab(page, 'Employees')

  await search(page).fill('ram')
  await expect(names(page)).toHaveText(['Rami'])
})

test('search finds a phone by its Arabic-Indic digits', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [
      employee({ id: 'e1', name: 'Sami', phone: '0599 123 456' }),
      employee({ id: 'e2', name: 'Huda', phone: '0522 000 111' }),
    ],
  }))
  await page.goto('/')
  await gotoTab(page, 'Employees')

  await search(page).fill('٠٥٩٩')
  await expect(names(page)).toHaveText(['Sami'])
})

test('list sorts by name, most pay this month, then most recent', async ({ page }) => {
  const now = new Date()
  const firstOfMonth = isoOf(new Date(now.getFullYear(), now.getMonth(), 1))
  // Pay entries on the 1st: Zaid earns most. Recent entries: Rami today, Amal 3 days ago.
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [
      employee({ id: 'e1', name: 'Amal' }),
      employee({ id: 'e2', name: 'Rami' }),
      employee({ id: 'e3', name: 'Zaid' }),
    ],
    entries: [
      entry({ id: 'p1', empId: 'e1', date: firstOfMonth, hours: 1 }),
      entry({ id: 'p2', empId: 'e2', date: firstOfMonth, hours: 3 }),
      entry({ id: 'p3', empId: 'e3', date: firstOfMonth, hours: 10 }),
      entry({ id: 'r2', empId: 'e2', date: isoOf(now), start: '08:00', end: '09:00' }),
      entry({ id: 'r1', empId: 'e1', date: daysAgoIso(3), hours: 1 }),
    ],
  }))
  await page.goto('/')
  await gotoTab(page, 'Employees')

  await expect(names(page)).toHaveText(['Amal', 'Rami', 'Zaid'])

  await page.locator('button.picker-sort').click()
  await page.locator('dialog[open]').getByRole('option', { name: 'Most pay this month' }).click()
  await expect(names(page)).toHaveText(['Zaid', 'Rami', 'Amal'])

  await page.locator('button.picker-sort').click()
  await page.locator('dialog[open]').getByRole('option', { name: 'Worked most recently' }).click()
  await expect(names(page)).toHaveText(['Rami', 'Amal', 'Zaid'])
})

test('add an employee with their own rate, then edit the name', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
  }))
  await page.goto('/')
  await gotoTab(page, 'Employees')

  await page.getByRole('button', { name: 'Add employee' }).first().click()
  const form = page.locator('dialog[open]')
  await fieldByLabel(page, 'Name').locator('input').fill('New Hire')
  await fieldByLabel(page, 'Own hourly rate').locator('input').fill('35')
  await form.getByRole('button', { name: 'Save' }).click()

  const row = page.locator('li', { hasText: 'New Hire' }).first()
  await expect(row).toContainText('35')
  await page.getByRole('button', { name: /New Hire/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New Hire')

  await page.getByRole('button', { name: 'Edit' }).click()
  await fieldByLabel(page, 'Name').locator('input').fill('Renamed Person')
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Renamed Person')
})

test('deleting an employee offers Undo, which restores them', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' }), employee({ id: 'e2', name: 'Huda' })],
  }))
  await page.goto('/')
  await gotoTab(page, 'Employees')

  await page.getByRole('button', { name: /Rami/ }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.locator('dialog[open]').getByRole('button', { name: 'Delete employee' }).click()
  const confirm = page.locator('dialog[open]').filter({ hasText: 'all of their logged time' })
  await confirm.getByRole('button', { name: 'Delete' }).click()

  // Click Undo before polling the list: the toast only lives 6s.
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(names(page)).toHaveText(['Huda', 'Rami'])
})
