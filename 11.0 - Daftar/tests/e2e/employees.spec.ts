import { test, expect } from '@playwright/test'
import { daysAgoIso, employee, entry, isoOf, makeState, payment } from '../helpers/state.ts'
import { dayRowLabel, fieldByLabel, gotoTab, listRow, openDialog, seedState, storedState, toast } from './helpers/seed.ts'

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

test('list sorts by name, most pay in the chosen period, then most recent', async ({ page }) => {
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

  await page.getByRole('button', { name: 'Name (A–Z)' }).click()
  await openDialog(page).getByRole('option', { name: 'Most pay in period' }).click()
  await expect(names(page)).toHaveText(['Zaid', 'Rami', 'Amal'])

  // the period it ranks by is chosen above the list: nobody worked last month, so back to name order
  await page.getByRole('radio', { name: 'Last month' }).click()
  await expect(names(page)).toHaveText(['Amal', 'Rami', 'Zaid'])

  await page.getByRole('button', { name: 'Most pay in period' }).click()
  await openDialog(page).getByRole('option', { name: 'Worked most recently' }).click()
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
  const form = openDialog(page)
  await fieldByLabel(page, 'Name').locator('input').fill('New Hire')
  await fieldByLabel(page, 'Own hourly rate').locator('input').fill('35')
  await form.getByRole('button', { name: 'Save' }).click()

  const row = listRow(page, 'New Hire')
  await expect(row).toContainText('35')
  await page.getByRole('button', { name: /New Hire/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New Hire')

  await page.getByRole('button', { name: 'Edit' }).click()
  await fieldByLabel(page, 'Name').locator('input').fill('Renamed Person')
  await openDialog(page).getByRole('button', { name: 'Save' }).click()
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
  await openDialog(page).getByRole('button', { name: 'Delete employee' }).click()
  const confirm = openDialog(page).filter({ hasText: 'all of their logged time' })
  await confirm.getByRole('button', { name: 'Delete' }).click()

  // Click Undo before polling the list: the toast only lives 6s.
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(names(page)).toHaveText(['Huda', 'Rami'])
})

test('Pay, Unpay and Delete work on everyone ticked, each with one Undo', async ({ page }) => {
  const day = daysAgoIso(0)
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Amal' }), employee({ id: 'e2', name: 'Rami' }), employee({ id: 'e3', name: 'Zaid' })],
    entries: [
      entry({ empId: 'e1', date: '2026-01-05', hours: 5 }), entry({ empId: 'e1', date: day, hours: 5 }),
      entry({ empId: 'e2', date: day, hours: 2 }), entry({ empId: 'e3', date: day, hours: 8 }),
    ],
    paid: [payment({ empId: 'e2', date: day, amount: 100 })], // 60 more than Rami's hours come to
  }))
  await page.goto('/')
  await gotoTab(page, 'Employees')
  const tickAll = async () => {
    await page.getByRole('button', { name: 'Select' }).click()
    await page.getByRole('checkbox', { name: 'All', exact: true }).check()
  }
  const sheet = openDialog(page)
  const undo = () => toast(page).getByRole('button', { name: 'Undo' }).click()
  const marks = async () => (await storedState(page)).paid.map((p) => [p.empId, p.amount]).sort()

  await tickAll()
  await page.getByRole('button', { name: 'Pay', exact: true }).click()
  await expect(sheet).toContainText('360') // Amal's two days and Zaid's; nothing is asked of Rami
  await sheet.getByRole('button', { name: 'Pay', exact: true }).click()
  await expect.poll(marks).toEqual([['e1', 100], ['e1', 100], ['e2', 100], ['e3', 160]])
  await undo()
  await expect.poll(marks).toEqual([['e2', 100]])

  await tickAll()
  await page.getByRole('button', { name: 'Unpay' }).click()
  await sheet.getByRole('button', { name: 'Unpay' }).click()
  await expect.poll(marks).toEqual([])
  await undo()
  await expect.poll(marks).toEqual([['e2', 100]])

  await tickAll()
  await page.getByRole('button', { name: 'Delete' }).click()
  await sheet.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('3 deleted')).toBeVisible()
  expect((await storedState(page)).entries).toHaveLength(0)
  await undo()
  await expect(names(page)).toHaveText(['Amal', 'Rami', 'Zaid'])
  const back = await storedState(page)
  expect([back.entries.length, back.paid.length, back.deleted.length]).toEqual([4, 1, 0])
})

for (const [button, answer] of [['Pay', 'Pay'], ['Pay', 'Cancel'], ['Delete', 'Delete']]) {
  test(`${button}: the question stays as asked while its sheet slides away after ${answer}`, async ({ page }) => {
    const ids = ['e1', 'e2']
    await seedState(page, makeState({
      settings: { rate: 20 },
      employees: ids.map((id) => employee({ id, name: id })),
      entries: ids.map((empId) => entry({ empId, date: daysAgoIso(1), hours: 5 })),
    }))
    await page.goto('/')
    await gotoTab(page, 'Employees')
    await page.getByRole('button', { name: 'Select' }).click()
    await page.getByRole('checkbox', { name: 'All', exact: true }).check()
    await page.locator('.pick-bar').getByRole('button', { name: button, exact: true }).click()
    const text = openDialog(page).locator('.confirm-text')
    const asked = await text.textContent()
    // every wording the sheet shows from the tap until it is gone
    const seen = text.evaluate((el) => new Promise<string[]>((done) => {
      const all = new Set<string>()
      const sheet = el.closest('dialog')!
      const look = () => {
        if (!sheet.open) return done([...all])
        const now = sheet.querySelector('.confirm-text')?.textContent
        if (now) all.add(now)
        requestAnimationFrame(look)
      }
      look()
    }))
    await openDialog(page).getByRole('button', { name: answer, exact: true }).click()
    expect(await seen).toEqual([asked])
  })
}

test('a raise in Settings leaves the days before today at the pay they had', async ({ page }) => {
  const now = new Date()
  const before = isoOf(new Date(now.getFullYear(), now.getMonth() - 1, 15))
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ empId: 'e1', date: before, hours: 5 }), entry({ empId: 'e1', date: daysAgoIso(0), hours: 5 })],
    paid: [payment({ empId: 'e1', date: before, amount: 100 })],
  }))
  await page.goto('/')
  await gotoTab(page, 'Settings')
  await fieldByLabel(page, 'Hourly rate').getByRole('textbox').fill('30')
  await gotoTab(page, 'Employees')
  await page.getByRole('button', { name: /Rami/ }).click()
  const remaining = page.locator('.ledger-pay dd')
  await page.getByRole('radio', { name: 'Today', exact: true }).click()
  await expect(remaining).toContainText('150')
  await page.getByRole('radio', { name: 'Last month' }).click()
  await expect(listRow(page, dayRowLabel(before))).toContainText('5h')
  await expect(remaining).toHaveText(/^\D*0(\.00)?\D*$/)
  await expect(page.locator('.paid-changed')).toHaveCount(0)
})

test('the Select bar slides in and out without making a short list scroll', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 800 })
  await seedState(page, makeState({ settings: { rate: 20 }, employees: [employee({ id: 'e1', name: 'Amal' }), employee({ id: 'e2', name: 'Rami' })] }))
  await page.goto('/')
  for (const tab of ['Today', 'Employees'] as const) {
    await gotoTab(page, tab)
    for (const name of ['Select', 'Cancel']) {
      // the most the screen could scroll on any frame of the slide
      const most = page.evaluate(() => new Promise<number>((done) => {
        const screen = document.querySelector('.screen')!
        const t0 = performance.now()
        let most = 0
        const look = () => {
          most = Math.max(most, screen.scrollHeight - screen.clientHeight)
          if (performance.now() - t0 < 900) requestAnimationFrame(look); else done(most)
        }
        look()
      }))
      await page.getByRole('button', { name, exact: true }).click()
      expect(await most, `${tab}, ${name}`).toBe(0)
    }
  }
})
