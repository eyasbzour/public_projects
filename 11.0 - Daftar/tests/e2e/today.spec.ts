import { test, expect } from '@playwright/test'
import { addHoursHM, daysAgoIso, employee, entry, hmOf, isoOf, makeState, minutesAgo } from '../helpers/state.ts'
import { listRow, openDialog, pickTime, seedState, storedState, toast } from './helpers/seed.ts'

const rowFor = (page: import('@playwright/test').Page, name: string) =>
  listRow(page, name)

test('clock in puts the person on shift with a since time and timer', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
  }))
  await page.goto('/')

  await rowFor(page, 'Rami').getByRole('button', { name: 'Clock in' }).click()

  await expect(page.getByRole('heading', { name: 'On shift' })).toBeVisible()
  await expect(rowFor(page, 'Rami')).toContainText('In since')
  await expect(rowFor(page, 'Rami').locator('.clock-timer')).toHaveText(/^\d+m$/)
  await expect(rowFor(page, 'Rami').getByRole('button', { name: 'Clock out' })).toBeVisible()
})

test('clock out after a few minutes shows the duration and takes them off shift', async ({ page }) => {
  const started = minutesAgo(10)
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: started.date, start: started.hm })],
  }))
  await page.goto('/')

  await rowFor(page, 'Rami').getByRole('button', { name: 'Clock out' }).click()

  // The toast carries the kept duration; the exact minute depends on when the click lands.
  const message = toast(page)
  await expect(message).toContainText(/Rami clocked out · \d+m/)
  await expect(message).not.toContainText('under a minute')
  await expect(page.getByRole('heading', { name: 'On shift' })).toHaveCount(0)
  await expect(rowFor(page, 'Rami').getByRole('button', { name: 'Clock in' })).toBeVisible()
})

test('clocking in late (past dayStart + grace) shows the late badge', async ({ page }) => {
  test.skip(hmOf(new Date()) === '00:00', 'a 00:00 clock-in is not late by design (late = 0)')
  const now = new Date()
  const sameDayStart = new Date(now.getTime() - 60 * 60_000)
  const crossesMidnight = isoOf(sameDayStart) !== isoOf(now)
  await seedState(page, makeState({
    settings: {
      rate: 20,
      dayStart: crossesMidnight ? '00:00' : hmOf(sameDayStart),
      lateGrace: crossesMidnight ? 0 : 5,
    },
    employees: [employee({ id: 'e1', name: 'Rami' })],
  }))
  await page.goto('/')

  await rowFor(page, 'Rami').getByRole('button', { name: 'Clock in' }).click()

  await expect(rowFor(page, 'Rami').locator('.late')).toContainText(/late$/)
})

test('auto-close on load closes a shift past the cap at start + cap', async ({ page }) => {
  const started = minutesAgo(5 * 60)
  const endHM = addHoursHM(started.hm, 3)
  await seedState(page, makeState({
    settings: { rate: 20, autoOutHrs: 3 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: started.date, start: started.hm })],
  }))
  await page.goto('/')

  await expect.poll(async () => (await storedState(page)).entries.find((e) => e.id === 'x1')?.end).toBe(endHM)
  await expect(rowFor(page, 'Rami').getByRole('button', { name: 'Clock out' })).toHaveCount(0)
})

test('auto-close says what it closed, and Undo keeps the shift open for good', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20, autoOutHrs: 8 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: daysAgoIso(40), start: '08:00' })],
  }))
  await page.goto('/')
  const end = async () => (await storedState(page)).entries.find((e) => e.id === 'x1')?.end
  const message = toast(page)
  await expect(message).toContainText("Rami's shift from")
  await expect(message).toContainText('closed at 8h')
  expect(await end()).toBe('16:00')

  await message.getByRole('button', { name: 'Undo' }).click()
  expect(await end()).toBeUndefined()
  await page.reload()
  await expect(rowFor(page, 'Rami')).toBeVisible()
  await expect(message).toHaveCount(0)
  expect(await end()).toBeUndefined()
})

test('auto-close control: with the cap off (0) the same open shift stays open', async ({ page }) => {
  const started = minutesAgo(5 * 60)
  await seedState(page, makeState({
    settings: { rate: 20, autoOutHrs: 0 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: started.date, start: started.hm })],
  }))
  await page.goto('/')

  await expect(rowFor(page, 'Rami').getByRole('button', { name: 'Clock out' })).toBeVisible()
  await expect.poll(async () => (await storedState(page)).entries.find((e) => e.id === 'x1')?.end).toBeUndefined()
})

test('clocking out a shift forgotten for days asks when it ended', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: daysAgoIso(3), start: '08:00' })],
  }))
  await page.goto('/')
  await rowFor(page, 'Rami').getByRole('button', { name: 'Clock out' }).click()
  const sheet = openDialog(page)
  await expect(sheet).toContainText('When did Rami finish?')
  await pickTime(page, 'End', '16:00')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await storedState(page)).entries.map((e) => [e.date, e.start, e.end])).toEqual([[daysAgoIso(3), '08:00', '16:00']])
  await expect(sheet).toHaveCount(0)
})

test('people ticked before a search are still clocked in with the rest', async ({ page }) => {
  const names = ['Adam', 'Basma', 'Dina', 'Farid', 'Huda', 'Karim', 'Lina', 'Nour', 'Rami']
  await seedState(page, makeState({ settings: { rate: 20 }, employees: names.map((name) => employee({ name })) }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Select' }).click()
  await rowFor(page, 'Adam').getByRole('checkbox').check()
  await page.getByPlaceholder('Search employees').fill('ram')
  await rowFor(page, 'Rami').getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Clock in (2)' }).click()
  await expect.poll(async () => (await storedState(page)).entries.length).toBe(2)
})
