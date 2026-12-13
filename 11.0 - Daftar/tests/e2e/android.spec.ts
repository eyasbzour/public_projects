import { test, expect } from '@playwright/test'
import { backupJson } from '../../src/lib/backup.ts'
import { daysAgoIso, employee, entry, isoOf, makeState, minutesAgo } from '../helpers/state.ts'
import { fakeAndroid, privateFiles } from './helpers/android.ts'
import { fieldByLabel, gotoTab, openDialog, pickTime, seedState, storedState, toast } from './helpers/seed.ts'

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

test('an empty notebook is not backed up, so it cannot push good backups out', async ({ page }) => {
  await fakeAndroid(page)
  await seedState(page, makeState())
  await page.goto('/')
  // the snapshots are written in the same opening moments, so by then a backup would be there too
  await expect.poll(async () => Object.keys(await privateFiles(page)).sort()).toEqual(['native-state.json', 'widget-state.json'])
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
