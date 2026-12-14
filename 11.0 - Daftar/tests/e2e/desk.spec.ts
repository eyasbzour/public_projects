import { test, expect } from '@playwright/test'
import { daysAgoIso, employee, entry, makeState } from '../helpers/state.ts'
import { gotoTab, seedState, storedState } from './helpers/seed.ts'

test.use({ viewport: { width: 1280, height: 800 } })

test('a wide window: the menu at the side, people and days open beside their lists', async ({ page }) => {
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Amal' }), employee({ id: 'e2', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e2', date: daysAgoIso(0), start: '00:00', end: '00:01' })],
  }))
  await page.goto('/')
  const menu = (await page.getByRole('navigation').boundingBox())!
  expect([menu.x, menu.height]).toEqual([0, 800])

  // clocking in moves a person from one column to the other
  await expect(page.getByText('Nobody is on shift right now.')).toBeVisible()
  await page.getByRole('button', { name: 'Clock in' }).first().click()
  await expect(page.locator('.today-group', { hasText: 'Not on shift' }).locator('.clock-name')).toHaveText(['Rami'])

  // the first person is open to begin with, and the list stays when another is
  await gotoTab(page, 'Employees')
  const title = page.locator('.top-title h1')
  await expect(title).toHaveText('Amal')
  await page.locator('button.emp-row', { hasText: 'Rami' }).click()
  await expect(title).toHaveText('Rami')
  await expect(page.locator('button.emp-row')).toHaveCount(2)

  // a sheet is a window in the middle, and Esc closes it
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const dialog = page.locator('dialog[open]')
  await expect(dialog).toHaveCSS('opacity', '1')
  const box = (await dialog.boundingBox())!
  expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThan(2)
  expect(Math.abs(box.y + box.height / 2 - 400)).toBeLessThan(2)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  // today's time is beside the month, and changes there
  await gotoTab(page, 'Calendar')
  await page.locator('.day-panel .day-group', { hasText: 'Rami' }).locator('.entry-row').click()
  await page.locator('.day-panel').getByRole('button', { name: 'Delete' }).click()
  await expect(page.locator('.day-panel .day-group')).toHaveCount(1)
  expect((await storedState(page)).entries.some((e: { id: string }) => e.id === 'x1')).toBe(false)

  await page.setViewportSize({ width: 1080, height: 700 }) // the narrowest it goes
  for (const tab of ['Today', 'Calendar', 'Employees', 'Settings'] as const) {
    await gotoTab(page, tab)
    expect(await page.evaluate(() => [...document.querySelectorAll('.app, .screen')].filter((e) => e.scrollWidth > e.clientWidth).length), tab).toBe(0)
  }
})
