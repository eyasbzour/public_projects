import type { Employee, Entry, Payment, Settings, State, Tombstone } from '../../src/lib/types.ts'
import { isoDate } from '../../src/lib/dates.ts'

/**
 * The localStorage key owned by src/lib/store.ts (`const KEY = 'daftar.v1'` there, not exported).
 * Exported here once so tests never hardcode it in several files; if store.ts ever exports it,
 * delete this and import theirs instead.
 */
export const STORAGE_KEY = 'daftar.v1'

let empSeq = 0
let entrySeq = 0

/** Defaults mirror src/lib/store.ts `defaults.settings`, except lang (fixed to 'en') and dayStart (set, so tests have a working day). */
export function baseSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    dayHours: 8,
    rate: 0,
    otMult: 1.5,
    payBy: 'hour',
    dayRate: 0,
    extraRate: 0,
    shortDay: 'part',
    partHour: 'part',
    currency: 'ILS',
    lang: 'en',
    theme: 'system',
    weekStart: 0,
    dayStart: '08:00',
    lateGrace: 5,
    clock: 12,
    empSort: 'name',
    bizName: '',
    bizPhone: '',
    autoOutHrs: 0,
    remindAt: '',
    ...overrides,
  }
}

export function employee(overrides: Partial<Employee> = {}): Employee {
  return { id: `emp-${++empSeq}`, name: 'Employee', ...overrides }
}

/** The fixed default date/at below are sentinels only: every caller must override them for its scenario. */
export function entry(overrides: Partial<Entry> = {}): Entry {
  return { id: `entry-${++entrySeq}`, empId: 'emp-1', date: '2026-12-01', ...overrides }
}

export function payment(overrides: Partial<Payment> = {}): Payment {
  return { empId: 'emp-1', date: '2026-12-01', at: '2026-12-02T10:00:00.000Z', ...overrides }
}

export function makeState(input: {
  employees?: Employee[]
  entries?: Entry[]
  settings?: Partial<Settings>
  paid?: Payment[]
  deleted?: Tombstone[]
} = {}): State {
  return {
    settings: baseSettings(input.settings),
    employees: input.employees ?? [],
    entries: input.entries ?? [],
    paid: input.paid ?? [],
    deleted: input.deleted ?? [],
  }
}

/* Local-date helpers for seeding relative to "today" (same formulas as src/lib/dates.ts). */

const pad = (n: number) => String(n).padStart(2, '0')

export const isoOf = isoDate

export const dateDaysAgo = (n: number, from = new Date()) =>
  new Date(from.getFullYear(), from.getMonth(), from.getDate() - n)

export const daysAgoIso = (n: number, from = new Date()) => isoOf(dateDaysAgo(n, from))

export const hmOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** "HH:MM" n minutes ago, plus its date; the date may be yesterday when `from` is early. */
export function minutesAgo(n: number, from = new Date()): { date: string; hm: string; at: Date } {
  const at = new Date(from.getTime() - n * 60_000)
  return { date: isoOf(at), hm: hmOf(at), at }
}

/** `iso` plus `hours` worth of "HH:MM" wall-clock wrap, for expectations about auto-close ends. */
export const addHoursHM = (hm: string, hours: number) => {
  const [h, m] = hm.split(':').map(Number)
  const t = (((h * 60 + m + Math.round(hours * 60)) % 1440) + 1440) % 1440
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}
