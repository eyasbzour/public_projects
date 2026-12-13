import { test, expect, type Page } from '@playwright/test'
import { daysAgoIso, employee, entry, isoOf, makeState, payment } from '../helpers/state.ts'
import { dayRowLabel, escapeRegExp, fieldByLabel, gotoTab, longDateLabel, monthIndexOfIso, monthIndexOfLabel, monthLabel, seedState, storedState } from './helpers/seed.ts'

async function openPerson(page: Page, name: string) {
  await page.goto('/')
  await gotoTab(page, 'Employees')
  await page.getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
}

/** Taps a day in the multi-day picker, turning its month first if needed. */
async function pickDay(page: Page, iso: string) {
  const head = page.locator('.days-pick-head')
  const label = head.locator('span')
  const target = monthLabel(iso)
  const targetIndex = monthIndexOfIso(iso)
  // The picker keeps its displayed month while mounted, so read the head label and step from there.
  for (let i = 0; i < 48; i++) {
    const current = (await label.innerText()).trim()
    if (current === target) break
    const step = monthIndexOfLabel(current) < targetIndex ? 'Next' : 'Previous'
    await head.getByRole('button', { name: step }).click()
  }
  await expect(label).toHaveText(target)
  await page.locator('dialog[open]').getByRole('button', { name: new RegExp(escapeRegExp(longDateLabel(iso))) }).click()
}

test('Add entry across multiple picked days creates an entry on each', async ({ page }) => {
  const picked = [daysAgoIso(2), daysAgoIso(1), isoOf(new Date())]
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x0', empId: 'e1', date: daysAgoIso(10), hours: 8 })],
  }))
  await openPerson(page, 'Rami')

  await page.getByRole('button', { name: 'Add entry' }).click()
  // The picker starts on today (already picked); add the two days before it.
  await pickDay(page, picked[0])
  await pickDay(page, picked[1])
  await page.locator('dialog[open]').getByRole('radio', { name: 'Hours only' }).click()
  await fieldByLabel(page, 'Hours').locator('input').fill('4')
  await page.locator('dialog[open]').getByRole('button', { name: 'Save 3 entries' }).click()

  const dates = (await storedState(page)).entries.filter((e) => e.empId === 'e1').map((e) => e.date).sort()
  expect(dates).toEqual([...picked, daysAgoIso(10)].sort())

  // Each preset shows only its own month, so verify each picked day under its month's preset.
  const now = new Date()
  const thisMonthIndex = now.getFullYear() * 12 + now.getMonth()
  const inMonth = (index: number) => picked.filter((iso) => monthIndexOfIso(iso) === index)
  const lastMonthPicks = inMonth(thisMonthIndex - 1)
  if (lastMonthPicks.length > 0) {
    await page.getByRole('radio', { name: 'Last month' }).click()
    for (const iso of lastMonthPicks) {
      await expect(page.locator('li.day-line').filter({ hasText: dayRowLabel(iso) })).toContainText('4h')
    }
  }
  await page.getByRole('radio', { name: 'Month', exact: true }).click()
  for (const iso of inMonth(thisMonthIndex)) {
    await expect(page.locator('li.day-line').filter({ hasText: dayRowLabel(iso) })).toContainText('4h')
  }
})

test('the week range total reflects the seeded entries', async ({ page }) => {
  const now = new Date()
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()) // settings.weekStart = 0 (Sunday)
  const weekStartIso = isoOf(weekStart)
  const todayIso = isoOf(now)
  const entries = weekStartIso === todayIso
    ? [entry({ id: 'w1', empId: 'e1', date: todayIso, hours: 12 })]
    : [
        entry({ id: 'w1', empId: 'e1', date: weekStartIso, hours: 8 }),
        entry({ id: 'w2', empId: 'e1', date: todayIso, hours: 4 }),
      ]
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries,
  }))
  await openPerson(page, 'Rami')

  await page.getByRole('radio', { name: 'Week' }).click()
  await expect(page.locator('.ledger')).toContainText('12h')
  // 8h at 20, plus either a second 4h day (80) or 4h overtime on one day (120).
  await expect(page.locator('.ledger')).toContainText(weekStartIso === todayIso ? '280' : '240')
})

test('marking a day paid via its round checkbox settles it', async ({ page }) => {
  const today = isoOf(new Date())
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: today, hours: 8 })],
  }))
  await openPerson(page, 'Rami')

  await page.getByRole('button', { name: 'Mark as paid' }).click()
  const confirm = page.locator('dialog[open]').filter({ hasText: 'as paid (' })
  await expect(confirm).toContainText('160')
  await confirm.getByRole('button', { name: 'Mark as paid' }).click()

  await expect(page.locator('button.day-paid')).toHaveAttribute('aria-label', 'Mark as unpaid')
  await expect(page.locator('.ledger')).toContainText('160')
})

test("editing a paid day's hours shows the owed delta", async ({ page }) => {
  const today = isoOf(new Date())
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: today, hours: 8 })],
    paid: [payment({ empId: 'e1', date: today, amount: 160 })],
  }))
  await openPerson(page, 'Rami')

  await page.locator('button.day-row').click()
  await page.locator('dialog[open]').locator('button.entry-row').click()
  await fieldByLabel(page, 'Hours').locator('input').fill('9')
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()

  const changed = page.locator('.paid-changed')
  await expect(changed).toContainText('owed')
  await expect(changed).toContainText('30')
})
