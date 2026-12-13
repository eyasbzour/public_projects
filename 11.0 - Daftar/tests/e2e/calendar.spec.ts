import { test, expect } from '@playwright/test'
import { daysAgoIso, employee, entry, makeState, payment } from '../helpers/state.ts'
import { gotoTab, longDateLabel, openCalendarDay, seedState } from './helpers/seed.ts'

const monthHeading = (d = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(d)

function seeded() {
  const paidDay = daysAgoIso(1)
  const state = makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' }), employee({ id: 'e2', name: 'Huda' })],
    entries: [
      entry({ id: 'x1', empId: 'e1', date: paidDay, hours: 8 }),
      entry({ id: 'x2', empId: 'e2', date: paidDay, hours: 4 }),
    ],
    paid: [
      payment({ empId: 'e1', date: paidDay, amount: 160 }),
      payment({ empId: 'e2', date: paidDay, amount: 80 }),
    ],
  })
  return { state, paidDay }
}

test('month heading follows next/previous, and the Today button returns', async ({ page }) => {
  await seedState(page, seeded().state)
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(monthHeading())
  await page.getByRole('button', { name: 'Next' }).click()
  const next = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(monthHeading(next))

  await page.getByRole('button', { name: 'Previous' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(monthHeading())

  await page.getByRole('button', { name: 'Next' }).click()
  await page.locator('main').getByRole('button', { name: 'Today' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(monthHeading())
})

test('a day where everyone who worked is paid shows the paid tick and legend', async ({ page }) => {
  const { state, paidDay } = seeded()
  await seedState(page, state)
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  const cell = page.getByRole('button', { name: new RegExp(longDateLabel(paidDay)) })
  await expect(cell).toHaveAttribute('aria-label', /Paid/)
  await expect(cell.locator('.cal-paid')).toBeVisible()
  await expect(page.locator('.cal-legend')).toContainText('Everyone paid')
})

test('the employee filter limits the day view to that person', async ({ page }) => {
  const { state, paidDay } = seeded()
  await seedState(page, state)
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  // Unfiltered, the day lists both people.
  await openCalendarDay(page, paidDay)
  let dialog = page.locator('dialog[open]')
  await expect(dialog).toContainText('Rami')
  await expect(dialog).toContainText('Huda')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await dialog.waitFor({ state: 'hidden' })

  // Filter to Huda, then the same day lists only her.
  await page.locator('button.picker-filter').click()
  await page.locator('dialog[open]').getByRole('option', { name: 'Huda' }).click()
  await openCalendarDay(page, paidDay)
  dialog = page.locator('dialog[open]')
  await expect(dialog).toContainText('Huda')
  await expect(dialog).not.toContainText('Rami')
})
