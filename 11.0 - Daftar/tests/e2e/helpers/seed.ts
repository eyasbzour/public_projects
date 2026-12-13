import { expect, type Page } from '@playwright/test'
import { STORAGE_KEY } from '../../helpers/state.ts'
import type { State } from '../../../src/lib/types.ts'

export { STORAGE_KEY }

/**
 * Seeds localStorage before the app boots. Guarded by a sessionStorage flag so the init script
 * runs only on the first navigation of the tab: a later reload must show the app's own writes,
 * not resurrect the seed.
 */
export async function seedState(page: Page, state: State) {
  await page.addInitScript(
    ({ key, value }) => {
      try {
        if (sessionStorage.getItem('daftar.test-seeded')) return
        sessionStorage.setItem('daftar.test-seeded', '1')
        localStorage.setItem(key, value)
      } catch { /* storage unavailable: the app boots to defaults */ }
    },
    { key: STORAGE_KEY, value: JSON.stringify(state) },
  )
}

/** Seeds a raw localStorage string (corrupt values, old shapes) under the same one-shot guard. */
export async function seedRaw(page: Page, storageKey: string, raw: string) {
  await page.addInitScript(
    ({ key, value }) => {
      try {
        if (sessionStorage.getItem('daftar.test-seeded')) return
        sessionStorage.setItem('daftar.test-seeded', '1')
        localStorage.setItem(key, value)
      } catch { /* storage unavailable: the app boots to defaults */ }
    },
    { key: storageKey, value: raw },
  )
}

/** The notebook as the app has it stored right now. */
export async function storedState(page: Page): Promise<State> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null') as State, STORAGE_KEY)
}

export async function gotoTab(page: Page, tab: 'Today' | 'Calendar' | 'Employees' | 'Settings') {
  await page.getByRole('navigation').getByRole('button', { name: tab }).click()
}

/** The <label class="field"> whose visible label is exactly `label` (hints may mention the word too). */
export function fieldByLabel(page: Page, label: string) {
  return page.locator('label.field').filter({ has: page.getByText(label, { exact: true }) })
}

/**
 * Sets a TimeField (the wheel picker) to `hm` ("HH:MM", 24-hour storage form).
 * Opens the field's sheet and taps the hour, minute and AM/PM wheel rows, then Done.
 */
export async function pickTime(page: Page, label: string, hm: string, opts: { clock12?: boolean } = {}) {
  const clock12 = opts.clock12 ?? true
  const [hStr, mStr] = hm.split(':')
  const h = Number(hStr)
  await fieldByLabel(page, label).getByRole('button').click()
  // The wheel sheet nested in the form's sheet: target it specifically (by its Hours listbox) so
  // waiting for it to hide isn't fooled by the form dialog that stays open underneath.
  const dialog = openDialog(page).filter({ has: page.getByRole('listbox', { name: 'Hours' }) })
  const hourText = clock12 ? String(h % 12 || 12) : String(h).padStart(2, '0')
  // Element clicks, not Playwright clicks: scrolling a row into view fights the wheel's own
  // scroll-snapping (the container scrolls, rows pass, and the readout ends up elsewhere).
  await dialog.getByRole('listbox', { name: 'Hours' }).getByRole('option', { name: hourText, exact: true }).evaluate((el: HTMLElement) => el.click())
  await dialog.getByRole('listbox', { name: 'Minutes' }).getByRole('option', { name: mStr.padStart(2, '0'), exact: true }).evaluate((el: HTMLElement) => el.click())
  if (clock12) {
    await dialog.getByRole('listbox', { name: 'AM/PM' }).getByRole('option', { name: h >= 12 ? 'PM' : 'AM', exact: true }).evaluate((el: HTMLElement) => el.click())
  }
  const expected = clock12 ? `${h % 12 || 12}:${mStr.padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}` : `${String(h).padStart(2, '0')}:${mStr.padStart(2, '0')}`
  await expect.poll(async () => (await dialog.locator('.time-readout').innerText()).replace(/\u00A0/g, ' ')).toBe(expected)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await dialog.waitFor({ state: 'hidden' })
}

/**
 * Browser share APIs, stubbed so exports take the predictable paths: files download,
 * text shares (captured into window.__sharedTexts for assertions).
 */
export async function stubShareApis(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>
    w.__sharedTexts = [] as string[]
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true })
    Object.defineProperty(navigator, 'share', {
      value: async (data: { text?: string }) => {
        if (data?.text) (w.__sharedTexts as string[]).push(data.text)
      },
      configurable: true,
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => { (w.__sharedTexts as string[]).push(t) } },
      configurable: true,
    })
  })
}

export async function sharedTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as Record<string, unknown>).__sharedTexts as string[] ?? [])
}

export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** "12 Dec 2026": the en-GB long date the app puts in a calendar day's label. */
export const longDateLabel = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, d))
}

/** "Sat 12 Dec": the weekday-short date the app shows for a day row. */
export const dayRowLabel = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d))
}

/** "December 2026": the month label the Calendar heading and the days picker show (en-GB, "Month YYYY"). */
export const monthLabel = (iso: string) => {
  const [y, m] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
}

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(2026, i, 1)))

/** Absolute month index (year * 12 + month) of a displayed "Month YYYY" label. */
export const monthIndexOfLabel = (label: string) => {
  const [monthName, year] = label.trim().split(/\s+/)
  return Number(year) * 12 + MONTH_NAMES.indexOf(monthName)
}

/** Absolute month index of an ISO day's month. */
export const monthIndexOfIso = (iso: string) => {
  const [y, m] = iso.split('-').map(Number)
  return y * 12 + (m - 1)
}

/**
 * Navigates the Calendar to `iso`'s month and clicks its day cell, which opens that day's sheet.
 * The Calendar keeps its displayed month while mounted, so read the heading and step from there
 * instead of assuming it starts on the current month.
 */
export async function openCalendarDay(page: Page, iso: string) {
  const target = monthLabel(iso)
  const targetIndex = monthIndexOfIso(iso)
  const heading = page.getByRole('heading', { level: 1 })
  for (let i = 0; i < 48; i++) {
    const current = (await heading.innerText()).trim()
    if (current === target) break
    const step = monthIndexOfLabel(current) < targetIndex ? 'Next' : 'Previous'
    await page.getByRole('button', { name: step }).click()
  }
  await expect(heading).toHaveText(target)
  await page.getByRole('button', { name: new RegExp(escapeRegExp(longDateLabel(iso))) }).click()
}

/** The currently open sheet dialog (sheets are native <dialog> elements). */
export const openDialog = (page: Page) => page.getByRole('dialog')

/** The message at the bottom of the screen, with its Undo if it has one. */
export const toast = (page: Page) => page.getByRole('status')

/** A row of a list, by any text in it. */
export const listRow = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text })
