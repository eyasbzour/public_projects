import { test, expect, type Page } from '@playwright/test'
import { daysAgoIso, employee, entry, makeState } from '../helpers/state.ts'
import { fieldByLabel, gotoTab, openCalendarDay, pickTime, seedState } from './helpers/seed.ts'

const people = () => [employee({ id: 'e1', name: 'Rami' }), employee({ id: 'e2', name: 'Huda' })]

async function openDay(page: Page, iso: string) {
  await openCalendarDay(page, iso)
  return page.locator('dialog[open]')
}

async function tickPerson(page: Page, name: string) {
  await page.locator('dialog[open]').locator('label.check-row', { hasText: name }).click()
}

test('add an entry by start and end times', async ({ page }) => {
  const day = daysAgoIso(1)
  await seedState(page, makeState({ settings: { rate: 20 }, employees: people() }))
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  const dialog = await openDay(page, day)
  await dialog.getByRole('button', { name: 'Add entry' }).click()
  await tickPerson(page, 'Rami')
  await pickTime(page, 'Start', '08:00')
  await pickTime(page, 'End', '16:30')
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()

  const reopened = await openDay(page, day)
  await expect(reopened).toContainText('Rami')
  await expect(reopened).toContainText('8h 30m')
  await expect(reopened).toContainText(/4:30/)
})

test('add an entry by plain hours', async ({ page }) => {
  const day = daysAgoIso(2)
  await seedState(page, makeState({ settings: { rate: 20 }, employees: people() }))
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  const dialog = await openDay(page, day)
  await dialog.getByRole('button', { name: 'Add entry' }).click()
  await tickPerson(page, 'Rami')
  await page.locator('dialog[open]').getByRole('radio', { name: 'Hours only' }).click()
  await fieldByLabel(page, 'Hours').locator('input').fill('6')
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()

  const reopened = await openDay(page, day)
  await expect(reopened).toContainText('Rami')
  await expect(reopened).toContainText('6h')
})

test('one entry can be added to several employees at once', async ({ page }) => {
  const day = daysAgoIso(3)
  await seedState(page, makeState({ settings: { rate: 20 }, employees: people() }))
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  const dialog = await openDay(page, day)
  await dialog.getByRole('button', { name: 'Add entry' }).click()
  await tickPerson(page, 'Rami')
  await tickPerson(page, 'Huda')
  await page.locator('dialog[open]').getByRole('radio', { name: 'Hours only' }).click()
  await fieldByLabel(page, 'Hours').locator('input').fill('5')
  await page.locator('dialog[open]').getByRole('button', { name: 'Save 2 entries' }).click()

  const reopened = await openDay(page, day)
  await expect(reopened).toContainText('Rami')
  await expect(reopened).toContainText('Huda')
  await expect(reopened.locator('.day-group')).toHaveCount(2)
})

test('editing an entry changes its times', async ({ page }) => {
  const day = daysAgoIso(1)
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: people(),
    entries: [entry({ id: 'x1', empId: 'e1', date: day, start: '08:00', end: '12:00' })],
  }))
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  const dialog = await openDay(page, day)
  await dialog.locator('button.entry-row').click()
  await pickTime(page, 'Start', '09:00')
  await pickTime(page, 'End', '13:00')
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()

  const reopened = await openDay(page, day)
  await expect(reopened).toContainText('9 AM–1 PM')
  await expect(reopened).toContainText('4h')
})

test('deleting an entry removes it and offers Undo', async ({ page }) => {
  const day = daysAgoIso(1)
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: people(),
    entries: [entry({ id: 'x1', empId: 'e1', date: day, start: '08:00', end: '12:00' })],
  }))
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  const dialog = await openDay(page, day)
  await dialog.locator('button.entry-row').click()
  await page.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click()

  await expect(page.locator('.toast')).toContainText('Entry deleted')
  const undo = page.locator('.toast').getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible()
  await undo.click()

  const reopened = await openDay(page, day)
  await expect(reopened).toContainText('Rami')
  await expect(reopened).toContainText('4h')
})

test("'Same as last time' fills the previous entry's values", async ({ page }) => {
  const day = daysAgoIso(1)
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: people(),
    entries: [entry({ id: 'x1', empId: 'e1', date: daysAgoIso(6), hours: 7 })],
  }))
  await page.goto('/')
  await gotoTab(page, 'Calendar')

  const dialog = await openDay(page, day)
  await dialog.getByRole('button', { name: 'Add entry' }).click()
  await tickPerson(page, 'Rami')
  await page.locator('dialog[open]').getByRole('button', { name: /Same as last time/ }).click()
  await expect(fieldByLabel(page, 'Hours').locator('input')).toHaveValue('7')

  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()
  const reopened = await openDay(page, day)
  await expect(reopened).toContainText('7h')
})
