import { useSyncExternalStore } from 'react'
import { autoCloseEnd, entryMinutes, isLive, isOpen } from './pay'
import { isoDate, nowHM } from './dates'
import { asciiDigits } from './names'
import { setTrouble } from './trouble'
import type { Employee, Entry, Payment, Settings, State, Tombstone } from './types'

const KEY = 'daftar.v1'

const defaults: State = {
  settings: {
    dayHours: 8,
    rate: 0,
    otMult: 1.5,
    payBy: 'hour',
    dayRate: 0,
    extraRate: 0,
    shortDay: 'part',
    partHour: 'part',
    currency: 'ILS',
    lang: navigator.language.startsWith('ar') ? 'ar' : 'en',
    theme: 'system',
    weekStart: 0,
    dayStart: '',
    lateGrace: 5,
    clock: 12,
    empSort: 'name',
    bizName: '',
    bizPhone: '',
    autoOutHrs: 0,
    remindAt: '',
  },
  employees: [],
  entries: [],
  paid: [],
  deleted: [],
}

/** Fills in what older saves (or backups) lack: settings added since, the paid list. */
const complete = (saved: Partial<State>): State => ({ ...defaults, ...saved, settings: { ...defaults.settings, ...saved.settings } })

/**
 * The notebook's own file in the Android app (NotebookPlugin.java), where write() returns once the
 * save is on the disk. The browser storage beside it is the spare. The web version has only that.
 */
const file = (globalThis as { DaftarNotebook?: { read: () => string; write: (text: string) => boolean } }).DaftarNotebook

/** A saved copy: the notebook and how many saves it has seen. The higher of two is the newer. */
type Saved = Partial<State> & { saves?: number }
let saves = 0

/** The copy, null if nothing was ever saved there, or 'damaged'. */
function read(text: () => string | null | undefined): Saved | null | 'damaged' {
  try { return JSON.parse(text() || 'null') } catch { return 'damaged' }
}

function load(): State {
  const inFile = read(() => file?.read()), inBrowser = read(() => localStorage.getItem(KEY))
  const own = inFile === 'damaged' ? null : inFile, spare = inBrowser === 'damaged' ? null : inBrowser
  const newest = own && (own.saves ?? 0) >= (spare?.saves ?? 0) ? own : spare
  if (!newest) {
    setTrouble('lost', inFile === 'damaged' || inBrowser === 'damaged')
    return defaults
  }
  setTrouble('read', inFile === 'damaged')
  const { saves: n = 0, ...saved } = newest
  saves = n
  try {
    const found = complete(saved)
    // no file yet (an update from before it), or its last save failed
    if (newest !== own && file) setTrouble('save', !file.write(JSON.stringify({ ...found, saves })))
    return found
  } catch { return defaults }
}

let state = load()
/** Nothing was saved on this device before this start. */
export const firstStart = state === defaults
const subs = new Set<() => void>()
let unwritten: string | null = null

/** Saves the notebook as it is now. A save that fails is said over the screen until one works. */
export function save() {
  const text = JSON.stringify({ ...state, saves: ++saves })
  let spared = true
  try { localStorage.setItem(KEY, text) } catch { spared = false }
  if (!file) return setTrouble('save', !spared)
  // once for everything a tap changes: paying a month marks every day of it
  if (unwritten == null) {
    queueMicrotask(() => {
      const last = unwritten!
      unwritten = null
      setTrouble('save', !file.write(last))
    })
  }
  unwritten = text
}

function update(fn: (s: State) => State) {
  state = fn(state)
  save()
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
  setTrouble('lost', false)
  return before
}

/**
 * Strict number parse that also takes Arabic or Persian digits. A comma separates thousands, never
 * decimals: 1,250 is 1250, and 7,5 is refused rather than guessed at. Empty or junk gives NaN.
 */
export const parseNum = (s: string) => {
  const n = asciiDigits(s.trim())
    .replace(/[\u066C\u060C]/g, ',') // Arabic thousands mark, Arabic comma
    .replace('\u066B', '.') // Arabic decimal mark
  if (n.includes(',') && !/^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(n)) return NaN
  return n ? Number(n.replaceAll(',', '')) : NaN
}

/** A number as its box shows it, "1,250.5", which parseNum reads back. */
export const numText = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 10 })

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
 * Clocks out everyone on the clock, or only the shift `id` (shifts open for over a day are left for
 * someone to fix), and returns the entries as they were, for Undo.
 */
export function clockOutAll(now = new Date(), id?: string): Entry[] {
  const live = state.entries.filter((e) => isLive(e, now.getTime()) && (!id || e.id === id))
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

/** Closes shifts that ran past the auto-close cap, at the cap. Returns them as they were. */
export function applyAutoClockOut(maxHrs: number, now = new Date()): Entry[] {
  if (!(maxHrs > 0)) return []
  const t = now.getTime()
  const closing = state.entries.filter((e) => autoCloseEnd(e, maxHrs, t))
  if (!closing.length) return []
  const ends = new Map(closing.map((e) => [e.id, autoCloseEnd(e, maxHrs, t)!]))
  const at = stamp()
  update((s) => ({ ...s, entries: s.entries.map((e) => (ends.has(e.id) ? { ...e, end: ends.get(e.id), updatedAt: at } : e)) }))
  return closing
}

/** Closes the given shifts at the given ends, if they are still on the clock. Returns them as they were. */
export function closeEntries(ends: { id: string; end: string }[]): Entry[] {
  const byId = new Map(ends.map((x) => [x.id, x.end]))
  const live = (e: Entry) => byId.has(e.id) && isOpen(e)
  const closing = state.entries.filter(live)
  if (!closing.length) return []
  const at = stamp()
  update((s) => ({ ...s, entries: s.entries.map((e) => (live(e) ? { ...e, end: byId.get(e.id), updatedAt: at } : e)) }))
  return closing
}

/** Undoes an auto-close: the shifts are open again, and stay so instead of closing at the next open. */
export function reopenEntries(closed: Entry[]) {
  restoreEntries(closed.map((e) => ({ ...e, keepOpen: true })))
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
