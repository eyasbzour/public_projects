import { test, expect } from '@playwright/test'
import { backupJson } from '../../src/lib/backup.ts'
import { daysAgoIso, employee, entry, isoOf, makeState, minutesAgo } from '../helpers/state.ts'
import { fakeAndroid, FULL_KEY, privateFiles } from './helpers/android.ts'
import { fieldByLabel, gotoTab, openDialog, pickTime, seedState, STORAGE_KEY, storedState, toast } from './helpers/seed.ts'

const backups = (files: Record<string, string>) => Object.keys(files).filter((p) => p.startsWith('daftar-backups/'))

test('an automatic backup is saved on opening, and one can be restored from Settings', async ({ page }) => {
  const older = makeState({ employees: [employee({ id: 'e2', name: 'Huda' })], entries: [entry({ id: 'x2', empId: 'e2', hours: 7 })] })
  await fakeAndroid(page, { 'daftar-backups/daftar-auto-20261201-090000.json': backupJson(older, '1.1.22') })
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await page.goto('/')
  await expect.poll(async () => backups(await privateFiles(page)).length).toBe(2)

  await gotoTab(page, 'Settings')
  await page.getByRole('button', { name: 'Restore backup' }).click()
  const sheet = openDialog(page)
  await sheet.getByRole('button', { name: /^1 Dec 2026/ }).click()
  await expect(sheet).toContainText('Employees: 1 · Entries: 1')
  await sheet.getByRole('button', { name: /Replace everything/ }).click()
  await sheet.getByRole('button', { name: 'Replace everything' }).click()
  await expect.poll(async () => (await storedState(page)).employees.map((e) => e.name)).toEqual(['Huda'])
})

test('the notebook has its own file, which wins when the browser storage falls behind', async ({ page }) => {
  await fakeAndroid(page)
  // as an app from before the file left it
  const before = makeState({ employees: [employee({ id: 'e1', name: 'Rami' }), employee({ id: 'e2', name: 'Huda' })] })
  await seedState(page, before)
  await page.goto('/')
  const inFile = async () => JSON.parse((await privateFiles(page))['notebook.json']) as typeof before
  expect((await inFile()).employees).toHaveLength(2)

  await page.getByRole('button', { name: 'Clock in' }).first().click()
  await expect.poll(async () => (await inFile()).entries.length).toBe(1)
  // what a power cut did: the browser storage is back to an older notebook
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(before)])
  await page.reload()
  await expect(page.getByRole('button', { name: 'Clock out' }).first()).toBeVisible()

  // and the other way round: a damaged file leaves the browser storage
  await page.getByRole('button', { name: 'Clock in' }).first().click()
  await expect.poll(async () => (await storedState(page)).entries.length).toBe(2)
  await page.evaluate(() => (window as unknown as { DaftarNotebook: { write: (t: string) => void } }).DaftarNotebook.write('{"cut sho'))
  await page.reload()
  await expect.poll(async () => (await inFile()).entries.length).toBe(2)
  await expect(page.getByRole('alert')).toContainText('this is the spare copy')
})

test('a save that fails is said until one works', async ({ page }) => {
  await fakeAndroid(page)
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await page.goto('/')
  await expect.poll(async () => backups(await privateFiles(page)).length).toBe(1)
  await page.evaluate((key) => sessionStorage.setItem(key, '1'), FULL_KEY)
  await page.getByRole('button', { name: 'Clock in' }).first().click()
  const bar = page.getByRole('alert')
  await expect(bar).toContainText("Couldn't save your latest changes")
  await bar.getByRole('button', { name: 'Try again' }).click()
  await expect(bar).toContainText("Couldn't save your latest changes")

  await page.evaluate((key) => sessionStorage.removeItem(key), FULL_KEY)
  await bar.getByRole('button', { name: 'Try again' }).click()
  await expect(bar).toContainText("Couldn't update the widget") // the next thing that failed
  expect((JSON.parse((await privateFiles(page))['notebook.json']) as { entries: unknown[] }).entries).toHaveLength(1)
  await page.getByRole('button', { name: 'Clock out' }).first().click()
  await expect(bar).toHaveCount(0)
})

test('an automatic backup that fails, and damaged clock-outs from the widget, are said', async ({ page }) => {
  await fakeAndroid(page, { 'widget-outs.json': '{"x1": 17' })
  await page.addInitScript((key) => sessionStorage.setItem(key, '1'), FULL_KEY)
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })] }))
  await page.goto('/')
  const bar = page.getByRole('alert')
  await expect(bar).toContainText("Couldn't save your latest changes") // the file could not be started
  await page.evaluate((key) => sessionStorage.removeItem(key), FULL_KEY)
  await bar.getByRole('button', { name: 'Try again' }).click()
  await expect(bar).toContainText("Couldn't read the clock-outs from the widget")
  await bar.getByRole('button', { name: 'Close' }).click()
  await expect(bar).toContainText("Couldn't keep an automatic backup")
})

test('an empty notebook is not backed up, so it cannot push good backups out', async ({ page }) => {
  await fakeAndroid(page)
  await seedState(page, makeState())
  await page.goto('/')
  // the snapshots are written in the same opening moments, so by then a backup would be there too
  await expect.poll(async () => Object.keys(await privateFiles(page)).sort()).toEqual(['native-state.json', 'notebook.json', 'widget-state.json'])
  await page.reload()
  await gotoTab(page, 'Settings')
  expect(backups(await privateFiles(page))).toEqual([])
})

test('the background check is handed open shifts only, and the widget times in the chosen clock', async ({ page }) => {
  const started = minutesAgo(30)
  await fakeAndroid(page)
  await seedState(page, makeState({
    settings: { clock: 12 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [
      entry({ id: 'old', empId: 'e1', date: daysAgoIso(3), start: '08:00', end: '16:00' }),
      entry({ id: 'hours', empId: 'e1', date: daysAgoIso(4), hours: 8 }),
      entry({ id: 'live', empId: 'e1', date: started.date, start: started.hm }),
    ],
  }))
  await page.goto('/')
  await expect.poll(async () => Object.keys(await privateFiles(page))).toEqual(expect.arrayContaining(['native-state.json', 'widget-state.json']))
  const files = await privateFiles(page)
  const native = JSON.parse(files['native-state.json']) as { am: string; pm: string; entries: { id: string }[] }
  expect(native.entries.map((e) => e.id)).toEqual(['live'])
  expect([native.am, native.pm]).toEqual(['AM', 'PM'])
  const widget = JSON.parse(files['widget-state.json']) as { onClock: { since: string }[] }
  expect(widget.onClock[0].since).toMatch(/^\d{1,2}:\d{2}\u00A0[AP]M$/)
})

test('a shift the background check closed is applied once, said, and its file cleared', async ({ page }) => {
  const started = minutesAgo(5 * 60)
  await fakeAndroid(page, { 'pending-closures.json': JSON.stringify({ closures: [{ id: 'x1', end: '00:00' }] }) })
  await seedState(page, makeState({
    settings: { autoOutHrs: 3 },
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: started.date, start: started.hm })],
  }))
  await page.goto('/')
  await expect(toast(page)).toContainText("Rami's shift from")
  expect((await storedState(page)).entries[0].end).toBeTruthy()
  expect(await privateFiles(page)).not.toHaveProperty('pending-closures.json')
})

test('a clock-out on the widget is written down at the moment it was tapped, and can be undone', async ({ page }) => {
  const [started, tapped] = [minutesAgo(5 * 60), minutesAgo(60)]
  const at = new Date(`${tapped.date}T${tapped.hm}:00`).getTime()
  await fakeAndroid(page, { 'widget-outs.json': JSON.stringify({ x1: at, gone: at }) })
  await seedState(page, makeState({
    settings: { autoOutHrs: 3 }, // past the limit too: the tap's own time wins
    employees: [employee({ id: 'e1', name: 'Rami' })],
    entries: [entry({ id: 'x1', empId: 'e1', date: started.date, start: started.hm })],
  }))
  await page.goto('/')
  await expect(toast(page)).toContainText('Rami clocked out · 4h')
  expect((await storedState(page)).entries[0].end).toBe(tapped.hm)
  await expect.poll(async () => Object.keys(await privateFiles(page))).not.toContain('widget-outs.json')
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await storedState(page)).entries[0].end).toBeFalsy()
})

test('reminder time can be set, persists, then cleared', async ({ page }) => {
  await fakeAndroid(page)
  await seedState(page, makeState({ employees: [employee({ id: 'e1', name: 'Rami' })], entries: [entry({ id: 'x', empId: 'e1', date: isoOf(new Date()), hours: 1 })] }))
  await page.goto('/')
  await gotoTab(page, 'Settings')
  const field = fieldByLabel(page, 'Remind about open shifts at').getByRole('button')
  await pickTime(page, 'Remind about open shifts at', '21:00')
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(field).toContainText('9:00')

  await field.click()
  await openDialog(page).getByRole('button', { name: 'Clear' }).click()
  await page.reload()
  await gotoTab(page, 'Settings')
  await expect(field).toContainText('Not set')
})
