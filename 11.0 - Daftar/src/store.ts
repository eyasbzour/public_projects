import { useSyncExternalStore } from 'react'
import { entryMinutes, isLive } from './pay'

export type Lang = 'en' | 'ar'
export type Theme = 'system' | 'light' | 'dark'
/** Employees list order: by name, by this month's pay (highest first), or by who worked last. */
export type EmpSort = 'name' | 'pay' | 'recent'

export type Settings = {
  dayHours: number
  rate: number
  otMult: number
  currency: string
  lang: Lang
  theme: Theme
  weekStart: number // 0 = Sunday ... 6 = Saturday, as Date.getDay()
  dayStart: string // "HH:MM" when work usually starts, or '' for no set start: time pickers open there, and later clock-ins show as late
  lateGrace: number // minutes after dayStart before a clock-in counts as late
  clock: 12 | 24 // how times are shown and picked; stored as "HH:MM" either way
  empSort: EmpSort // the order of the Employees list
}

/** `updatedAt` (ISO time) is set on every save, so merging two phones can tell which version is newer. */
export type Employee = { id: string; name: string; phone?: string; rate?: number; updatedAt?: string }

/** One stretch of work. Either start+end (end missing = still clocked in) or a plain hours figure. */
export type Entry = { id: string; empId: string; date: string; start?: string; end?: string; hours?: number; updatedAt?: string }

/**
 * One day of one person's pay, settled. Kept apart from the entries, which stay editable.
 * `amount` is the day's pay when it was marked; marks from 1.1.5 to 1.1.7 have none.
 */
export type Payment = { empId: string; date: string; at: string; amount?: number }

/**
 * A note that something was deleted here (a person, an entry, or a day's paid mark, whose id is
 * "<empId> <date>"), so merging a backup from another phone deletes it there too instead of
 * bringing it back. Kept small: just what and when.
 */
export type Tombstone = { kind: 'employee' | 'entry' | 'paid'; id: string; at: string }

export type State = { settings: Settings; employees: Employee[]; entries: Entry[]; paid: Payment[]; deleted: Tombstone[] }

const KEY = 'daftar.v1'

const defaults: State = {
  settings: {
    dayHours: 8,
    rate: 0,
    otMult: 1.5,
    currency: 'ILS',
    lang: navigator.language.startsWith('ar') ? 'ar' : 'en',
    theme: 'system',
    weekStart: 0,
    dayStart: '08:00',
    lateGrace: 5,
    clock: 12,
    empSort: 'name',
  },
  employees: [],
  entries: [],
  paid: [],
  deleted: [],
}

/** Fills in what older saves (or backups) lack: settings added since, the paid list. */
const complete = (saved: Partial<State>): State => ({ ...defaults, ...saved, settings: { ...defaults.settings, ...saved.settings } })

function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (saved) return complete(saved)
  } catch { /* corrupt storage falls back to defaults */ }
  return defaults
}

let state = load()
const subs = new Set<() => void>()

function update(fn: (s: State) => State) {
  state = fn(state)
  localStorage.setItem(KEY, JSON.stringify(state))
  subs.forEach((f) => f())
}

export function useStore() {
  return useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => state)
}

export const getState = () => state

/** Replaces the whole notebook (restoring a backup). Returns what was there, for Undo. */
export function replaceState(next: Partial<State>): State {
  const before = state
  update(() => complete(next))
  return before
}

/** Search by name, or by phone digits ignoring spaces and dashes. */
export { matchesSearch } from './names'

/** Strict number parse that also accepts a decimal comma. Empty or junk gives NaN. */
export const parseNum = (s: string) => (s.trim() ? Number(s.trim().replace(',', '.')) : NaN)

export { sortByName } from './names'

/* ---------- dates ---------- */

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const nowHM = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
/** "HH:MM" plus some hours, round the clock (22:00 + 8 = 06:00). */
export const addHours = (hm: string, hours: number) => {
  const [h, m] = hm.split(':').map(Number)
  const t = (((h * 60 + m + Math.round(hours * 60)) % 1440) + 1440) % 1440
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}
export const parseDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/* ---------- actions ---------- */

const stamp = () => new Date().toISOString()
/** Adds deletion notes, replacing older notes for the same things. */
const forget = (s: State, kind: Tombstone['kind'], ids: string[], at = stamp()): Tombstone[] => [
  ...s.deleted.filter((d) => !(d.kind === kind && ids.includes(d.id))),
  ...ids.map((id) => ({ kind, id, at })),
]
const paidKey = (empId: string, date: string) => `${empId} ${date}`

export function saveSettings(patch: Partial<Settings>) {
  update((s) => ({ ...s, settings: { ...s.settings, ...patch } }))
}

export function saveEmployee(emp: Omit<Employee, 'id'> & { id?: string }): string {
  const id = emp.id ?? crypto.randomUUID()
  update((s) => ({
    ...s,
    employees: emp.id
      ? s.employees.map((e) => (e.id === id ? { ...emp, id, updatedAt: stamp() } : e))
      : [...s.employees, { ...emp, id, updatedAt: stamp() }],
  }))
  return id
}

/** What deleting a person took away, for Undo. */
export type Removed = { employee: Employee; entries: Entry[]; paid: Payment[] }

export function deleteEmployee(id: string): Removed | null {
  const employee = state.employees.find((e) => e.id === id)
  if (!employee) return null
  const removed = { employee, entries: state.entries.filter((e) => e.empId === id), paid: state.paid.filter((p) => p.empId === id) }
  update((s) => ({
    ...s,
    employees: s.employees.filter((e) => e.id !== id),
    entries: s.entries.filter((e) => e.empId !== id),
    paid: s.paid.filter((p) => p.empId !== id),
    // the person's note covers their time and paid marks too
    deleted: forget(s, 'employee', [id]),
  }))
  return removed
}

/** Undoes deleteEmployee: the person comes back with their time and paid days. */
export function restoreEmployee({ employee, entries, paid }: Removed) {
  update((s) => ({
    ...s,
    employees: [...s.employees.filter((e) => e.id !== employee.id), employee],
    entries: [...s.entries.filter((e) => e.empId !== employee.id), ...entries],
    paid: [...s.paid.filter((p) => p.empId !== employee.id), ...paid],
    deleted: s.deleted.filter((d) => !(d.kind === 'employee' && d.id === employee.id)),
  }))
}

export function saveEntry(entry: Omit<Entry, 'id'> & { id?: string }): string {
  const id = entry.id ?? crypto.randomUUID()
  // an entry moved to another day or person can leave its old day empty
  update((s) => prunePaid({
    ...s,
    entries: entry.id
      ? s.entries.map((e) => (e.id === id ? { ...entry, id, updatedAt: stamp() } : e))
      : [...s.entries, { ...entry, id, updatedAt: stamp() }],
  })[0])
  return id
}

/** Undoes adding an entry (clocking in): gone as if never made, so it leaves no deletion note. */
export function unaddEntry(id: string) {
  update((s) => prunePaid({ ...s, entries: s.entries.filter((e) => e.id !== id) })[0])
}

/**
 * Drops the paid marks of days that no longer have any time, so a day logged again later starts
 * unpaid. Returns the marks it dropped, for an undo to put back.
 */
function prunePaid(s: State): [State, Payment[]] {
  const worked = new Set(s.entries.map((e) => `${e.empId} ${e.date}`))
  const gone = s.paid.filter((p) => !worked.has(`${p.empId} ${p.date}`))
  return gone.length ? [{ ...s, paid: s.paid.filter((p) => !gone.includes(p)) }, gone] : [s, []]
}

/** Deletes an entry. Returns the paid marks that went with it (its day had no other time). */
export function deleteEntry(id: string): Payment[] {
  let gone: Payment[] = []
  update((s) => {
    const [next, dropped] = prunePaid({ ...s, entries: s.entries.filter((e) => e.id !== id), deleted: forget(s, 'entry', [id]) })
    gone = dropped
    return next
  })
  return gone
}

/**
 * Settles one person's day at `amount`, or clears the mark with null. Marking a day again
 * replaces its record, so re-marking a changed day settles it at its new pay.
 */
export function markPaid(empId: string, date: string, amount: number | null) {
  update((s) => {
    const others = s.paid.filter((p) => !(p.empId === empId && p.date === date))
    const key = paidKey(empId, date)
    return amount == null
      ? { ...s, paid: others, deleted: forget(s, 'paid', [key]) }
      : { ...s, paid: [...others, { empId, date, at: stamp(), amount }], deleted: s.deleted.filter((d) => !(d.kind === 'paid' && d.id === key)) }
  })
}

export const openEntry = (entries: Entry[], empId: string) =>
  entries.find((e) => e.empId === empId && e.start && !e.end && e.hours == null)

/** Returns the new entry's id, for Undo. */
export function clockIn(empId: string): string {
  const now = new Date()
  return saveEntry({ empId, date: isoDate(now), start: nowHM(now) })
}

/** Continue a shift that was clocked out: the entry is open again from its original start. */
export function resumeEntry(entry: Entry) {
  saveEntry({ ...entry, end: undefined })
}

/**
 * Clocks out everyone on the clock (shifts open for over a day are left for someone to fix) and
 * returns the entries as they were, for Undo.
 */
export function clockOutAll(now = new Date()): Entry[] {
  const live = state.entries.filter((e) => isLive(e, now.getTime()))
  const end = nowHM(now), today = isoDate(now)
  const ids = new Set(live.map((e) => e.id))
  const at = stamp()
  // like clockOut: a shift clocked out in the same minute it began is dropped
  const dropped = live.filter((e) => e.date === today && e.start === end).map((e) => e.id)
  update((s) => ({
    ...s,
    entries: s.entries.flatMap((e) => (!ids.has(e.id) ? [e] : dropped.includes(e.id) ? [] : [{ ...e, end, updatedAt: at }])),
    deleted: dropped.length ? forget(s, 'entry', dropped, at) : s.deleted,
  }))
  return live
}

/** Puts entries back exactly as given (Undo): replaces ones that still exist, re-adds deleted ones. */
export function restoreEntries(list: Entry[], payments: Payment[] = []) {
  const ids = new Set(list.map((e) => e.id))
  update((s) => ({
    ...s,
    entries: [...s.entries.filter((e) => !ids.has(e.id)), ...list],
    paid: [...s.paid, ...payments],
    // undone deletions are no longer deletions
    deleted: s.deleted.filter((d) => !(d.kind === 'entry' && ids.has(d.id))),
  }))
}

/**
 * Clocking out in the same minute as clocking in is treated as a mis-tap: the empty entry is
 * dropped. Returns the shift's minutes, or null when it was dropped; restoreEntries([entry]) undoes.
 */
export function clockOut(entry: Entry): number | null {
  const end = nowHM()
  if (entry.date === isoDate(new Date()) && end === entry.start) {
    deleteEntry(entry.id)
    return null
  }
  saveEntry({ ...entry, end })
  return entryMinutes({ ...entry, end })
}
