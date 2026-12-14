import { useSyncExternalStore } from 'react'
import { autoCloseEnd, isLive, isOpen, keepEarlier, ownRates, payRules } from './pay'
import { isoDate, nowHM } from './dates'
import { asciiDigits } from './names'
import { setTrouble } from './trouble'
import type { Employee, Entry, Settings, State, Tombstone } from './types'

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

/** Saves the notebook as it is now. A save that fails is said over the screen until one works. */
export function save() {
  const text = JSON.stringify({ ...state, saves: ++saves })
  let spared = true
  try { localStorage.setItem(KEY, text) } catch { spared = false }
  // beside the file the browser storage is only a spare, so it may fail unsaid
  setTrouble('save', file ? !file.write(text) : !spared)
}

/** Takes one action back: whatever it added, changed or removed is as it was before, and everything else stays as it is now. */
export type Undo = () => void

/** Every action is one of these: all it changes at once, one save, and its own Undo. */
function update(fn: (s: State) => State): Undo {
  const was = state
  const became = state = fn(state)
  save()
  subs.forEach((f) => f())
  return () => void update((s) => putBack(s, was, became))
}

function putBack(s: State, was: State, became: State): State {
  const back = <T>(key: (x: T) => string, now: T[], a: T[], b: T[]) => {
    const inA = new Set(a), inB = new Set(b)
    const touched = new Set([...a.filter((x) => !inB.has(x)), ...b.filter((x) => !inA.has(x))].map(key))
    return touched.size ? [...now.filter((x) => !touched.has(key(x))), ...a.filter((x) => touched.has(key(x)))] : now
  }
  const changed = (Object.keys({ ...was.settings, ...became.settings }) as (keyof Settings)[]).filter((k) => was.settings[k] !== became.settings[k])
  return prunePaid({
    settings: changed.length ? { ...s.settings, ...Object.fromEntries(changed.map((k) => [k, was.settings[k]])) } : s.settings,
    employees: back((e) => e.id, s.employees, was.employees, became.employees),
    entries: back((e) => e.id, s.entries, was.entries, became.entries),
    paid: back((p) => paidKey(p.empId, p.date), s.paid, was.paid, became.paid),
    deleted: back((d) => `${d.kind} ${d.id}`, s.deleted, was.deleted, became.deleted),
  })
}

export function useStore() {
  return useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => state)
}

export const getState = () => state

/** Replaces the whole notebook (restoring a backup). */
export function replaceState(next: Partial<State>): Undo {
  const undo = update(() => complete(next))
  setTrouble('lost', false)
  return undo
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
const forget = (s: State, kind: Tombstone['kind'], ids: string[]): Tombstone[] => {
  const at = stamp()
  return [...s.deleted.filter((d) => !(d.kind === kind && ids.includes(d.id))), ...ids.map((id) => ({ kind, id, at }))]
}
const paidKey = (empId: string, date: string) => `${empId} ${date}`

/** A change of pay counts from today: the days before it keep what they went by (pay.ts, keepEarlier). */
export function saveSettings(patch: Partial<Settings>) {
  const today = isoDate(new Date())
  return update((s) => {
    const next = { ...s.settings, ...patch }
    const earlier = keepEarlier(s.settings.earlier, payRules(s.settings), payRules(next), today, s.entries.some((e) => e.date < today))
    return { ...s, settings: { ...next, earlier } }
  })
}

/** Adds or edits a person. An own rate counts from today, like any change of pay. */
export function saveEmployee(emp: Omit<Employee, 'id' | 'earlier'> & { id?: string }): string {
  const id = emp.id ?? crypto.randomUUID()
  const today = isoDate(new Date())
  update((s) => ({
    ...s,
    employees: emp.id
      ? s.employees.map((e) => (e.id === id
        ? { ...emp, id, earlier: keepEarlier(e.earlier, ownRates(e), ownRates(emp), today, s.entries.some((x) => x.empId === id && x.date < today)), updatedAt: stamp() }
        : e))
      : [...s.employees, { ...emp, id, updatedAt: stamp() }],
  }))
  return id
}

export function deleteEmployees(ids: string[]): Undo {
  const gone = new Set(ids)
  return update((s) => ({
    ...s,
    employees: s.employees.filter((e) => !gone.has(e.id)),
    entries: s.entries.filter((e) => !gone.has(e.empId)),
    paid: s.paid.filter((p) => !gone.has(p.empId)),
    // a person's note covers their time and paid marks too
    deleted: forget(s, 'employee', ids),
  }))
}

/** Adds entries, or with an id edits that one. An open shift that was kept open stays so. */
export function saveEntries(list: (Omit<Entry, 'id' | 'keepOpen'> & { id?: string })[]): Undo {
  const at = stamp()
  const edits = new Map(list.filter((e) => e.id).map((e) => [e.id, e]))
  const added = list.filter((e) => !e.id).map((e): Entry => ({ ...e, id: crypto.randomUUID(), updatedAt: at }))
  // an entry moved to another day or person can leave its old day empty
  return update((s) => prunePaid({
    ...s,
    entries: [...s.entries.map((e) => {
      const edit = edits.get(e.id)
      if (!edit) return e
      const next: Entry = { ...edit, id: e.id, updatedAt: at }
      return e.keepOpen && isOpen(next) ? { ...next, keepOpen: true as const } : next
    }), ...added],
  }))
}

/** Drops the paid marks of days that no longer have any time, so a day logged again later starts unpaid. */
function prunePaid(s: State): State {
  const worked = new Set(s.entries.map((e) => paidKey(e.empId, e.date)))
  const paid = s.paid.filter((p) => worked.has(paidKey(p.empId, p.date)))
  return paid.length === s.paid.length ? s : { ...s, paid }
}

export const deleteEntry = (id: string): Undo =>
  update((s) => prunePaid({ ...s, entries: s.entries.filter((e) => e.id !== id), deleted: forget(s, 'entry', [id]) }))

/**
 * Settles people's days, each at its `amount`, or clears the mark where that is null. Marking a day
 * again replaces its record, so re-marking a changed day settles it at its new pay.
 */
export function markPaid(days: { empId: string; date: string; amount: number | null }[]): Undo {
  const at = stamp()
  const keys = new Set(days.map((d) => paidKey(d.empId, d.date)))
  const cleared = days.filter((d) => d.amount == null).map((d) => paidKey(d.empId, d.date))
  return update((s) => ({
    ...s,
    paid: [...s.paid.filter((p) => !keys.has(paidKey(p.empId, p.date))), ...days.flatMap(({ empId, date, amount }) => (amount == null ? [] : [{ empId, date, at, amount }]))],
    deleted: [...s.deleted.filter((d) => !(d.kind === 'paid' && keys.has(d.id))), ...cleared.map((id) => ({ kind: 'paid' as const, id, at }))],
  }))
}

/* ---------- on and off the clock ---------- */

export const openEntry = (entries: Entry[], empId: string) => entries.find((e) => e.empId === empId && isOpen(e))

export function clockIn(empIds: string[], now = new Date()): Undo {
  return saveEntries(empIds.map((empId) => ({ empId, date: isoDate(now), start: nowHM(now) })))
}

/** `closed` shifts have their end; `dropped` ones ended the minute they began, a mis-tap, and are gone. */
export type ClockedOut = { closed: Entry[]; dropped: Entry[]; undo: Undo }

/**
 * Clocks out the shifts `ids`, or everyone, now or each at its own moment. A shift open for over a
 * day is a clock-out someone forgot: the time now says nothing about when it ended, so it is left
 * on the clock for someone to enter that.
 */
export function clockOut(ids?: string[], at?: (id: string) => Date): ClockedOut {
  const now = new Date(), saved = stamp(), only = ids && new Set(ids)
  const closed: Entry[] = [], dropped: Entry[] = []
  for (const e of state.entries) {
    if (only && !only.has(e.id)) continue
    const when = at?.(e.id) ?? now, end = nowHM(when)
    if (!isLive(e, when.getTime())) continue
    if (e.start === end && e.date === isoDate(when)) dropped.push(e)
    else closed.push({ ...e, end, updatedAt: saved })
  }
  return { closed, dropped, undo: closed.length + dropped.length ? endShifts(closed, dropped) : () => {} }
}

/** Closes shifts that ran past the auto-close limit, at the limit. Undoing it puts them back on the clock. */
export function applyAutoClockOut(now = Date.now()): ClockedOut {
  const saved = stamp()
  const closed = state.entries.flatMap((e) => {
    const end = autoCloseEnd(e, state.settings.autoOutHrs, now)
    return end ? [{ ...e, end, updatedAt: saved }] : []
  })
  if (closed.length) endShifts(closed, [])
  return { closed, dropped: [], undo: () => void reopen(closed) }
}

function endShifts(closed: Entry[], dropped: Entry[]): Undo {
  const ended = new Map(closed.map((e) => [e.id, e])), gone = new Set(dropped)
  return update((s) => prunePaid({
    ...s,
    entries: s.entries.filter((e) => !gone.has(e)).map((e) => ended.get(e.id) ?? e),
    deleted: forget(s, 'entry', dropped.map((e) => e.id)),
  }))
}

/**
 * Puts ended shifts back on the clock from their original start. One already past the auto-close
 * limit is kept open from here: it would close again at the next opening.
 */
export function reopen(shifts: Entry[], now = Date.now()): Undo {
  const ids = new Set(shifts.map((e) => e.id)), saved = stamp()
  return update((s) => ({
    ...s,
    entries: s.entries.map((e) => {
      if (!ids.has(e.id)) return e
      const open: Entry = { ...e, end: undefined, updatedAt: saved }
      return autoCloseEnd(open, s.settings.autoOutHrs, now) ? { ...open, keepOpen: true } : open
    }),
  }))
}
