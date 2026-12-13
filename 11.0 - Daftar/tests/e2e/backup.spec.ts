import { test, expect } from '@playwright/test'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { daysAgoIso, employee, entry, makeState } from '../helpers/state.ts'
import { gotoTab, openDialog, seedState, STORAGE_KEY, storedState, stubShareApis, toast } from './helpers/seed.ts'

test('save, mutate, restore: merge counts show, Replace replaces, Undo brings the mutated data back', async ({ page }) => {
  await stubShareApis(page)
  await seedState(page, makeState({
    settings: { rate: 20 },
    employees: [employee({ id: 'e1', name: 'Rami' }), employee({ id: 'e2', name: 'Huda' })],
    entries: [
      entry({ id: 'x1', empId: 'e1', date: daysAgoIso(1), hours: 8 }),
      entry({ id: 'x2', empId: 'e2', date: daysAgoIso(1), hours: 6 }),
    ],
  }))
  await page.goto('/')
  await gotoTab(page, 'Settings')

  // Save a backup with the app itself.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save backup' }).click(),
  ])
  const backupPath = join(tmpdir(), `daftar-e2e-backup-${Date.now()}.json`)
  await download.saveAs(backupPath)
  const saved = JSON.parse(await readFile(backupPath, 'utf8')) as {
    app: string; format: number; data: { employees: { name: string }[]; entries: unknown[] }
  }
  expect(saved.app).toBe('daftar')
  expect(saved.format).toBe(1)
  expect(saved.data.employees.map((e) => e.name).sort()).toEqual(['Huda', 'Rami'])
  expect(saved.data.entries).toHaveLength(2)

  // Mutate the notebook: Huda and her entry are gone.
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key) ?? 'null') as {
      employees: { id: string }[]; entries: { empId: string }[]
    }
    s.employees = s.employees.filter((e) => e.id !== 'e2')
    s.entries = s.entries.filter((e) => e.empId !== 'e2')
    localStorage.setItem(key, JSON.stringify(s))
  }, STORAGE_KEY)
  await page.reload()
  await gotoTab(page, 'Settings')

  await page.getByRole('button', { name: 'Restore backup' }).click()
  await page.locator('input[type="file"]').setInputFiles(backupPath)

  // The merge sheet appears with the counts of what the backup would add back.
  const sheet = openDialog(page)
  await expect(sheet).toContainText(/Employees: 2 · Entries: 2/)
  await sheet.getByRole('button', { name: /Merge with this phone/ }).click()
  await expect(sheet).toContainText('New from the backup: employees 1 · days 1 · paid marks 0')

  // Back out, choose Replace, and confirm.
  await sheet.getByRole('button', { name: 'Back' }).click()
  await sheet.getByRole('button', { name: /Replace everything/ }).click()
  await expect(sheet).toContainText('Replace everything on this phone with the backup')
  await sheet.getByRole('button', { name: 'Replace everything' }).click()

  await expect(toast(page)).toContainText('Backup restored')

  // Click Undo before any stored-state polling: the toast only lives 6s (writes are synchronous).
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await storedState(page)).employees.map((e) => e.name)).toEqual(['Rami'])

  await rm(backupPath, { force: true })
})
