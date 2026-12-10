import { useSyncExternalStore } from 'react'
import { isLive } from './pay'

export type Lang = 'en' | 'ar'
export type Theme = 'system' | 'light' | 'dark'

export type Settings = {
  dayHours: number
  rate: number
  otMult: number
  currency: string
  lang: Lang
  theme: Theme
  weekStart: number // 0 = Sunday ... 6 = Saturday, as Date.getDay()
}

export type Employee = { id: string; name: string; phone?: string; rate?: number }

/** One stretch of work. Either start+end (end missing = still clocked in) or a plain hours figure. */
export type Entry = { id: string; empId: string; date: string; start?: string; end?: string; hours?: number }

/** One day of one person's pay, settled. Kept apart from the entries, which stay editable. */
export type Payment = { empId: string; date: string; at: string }

export type State = { settings: Settings; employees: Employee[]; entries: Entry[]; paid: Payment[] }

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
  },
  employees: [],
  entries: [],
  paid: [],
}

function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (saved) return { ...defaults, ...saved, settings: { ...defaults.settings, ...saved.settings } }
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

/** Search by name, or by phone digits ignoring spaces and dashes. */
export function matchesSearch(emp: Employee, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  const digits = needle.replace(/\D/g, '')
  return emp.name.toLowerCase().includes(needle) || (!!digits && !!emp.phone?.replace(/\D/g, '').includes(digits))
}

/** Strict number parse that also accepts a decimal comma. Empty or junk gives NaN. */
export const parseNum = (s: string) => (s.trim() ? Number(s.trim().replace(',', '.')) : NaN)

export const sortByName = (list: Employee[], locale: string) =>
  [...list].sort((a, b) => a.name.localeCompare(b.name, locale))

/* ---------- dates ---------- */

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const nowHM = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
export const parseDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/* ---------- actions ---------- */

export function saveSettings(patch: Partial<Settings>) {
  update((s) => ({ ...s, settings: { ...s.settings, ...patch } }))
}

export function saveEmployee(emp: Omit<Employee, 'id'> & { id?: string }): string {
  const id = emp.id ?? crypto.randomUUID()
  update((s) => ({
    ...s,
    employees: emp.id
      ? s.employees.map((e) => (e.id === id ? { ...emp, id } : e))
      : [...s.employees, { ...emp, id }],
  }))
  return id
}

export function deleteEmployee(id: string) {
  update((s) => ({
    ...s,
    employees: s.employees.filter((e) => e.id !== id),
    entries: s.entries.filter((e) => e.empId !== id),
    paid: s.paid.filter((p) => p.empId !== id),
  }))
}

export function saveEntry(entry: Omit<Entry, 'id'> & { id?: string }) {
  const id = entry.id ?? crypto.randomUUID()
  update((s) => ({
    ...s,
    entries: entry.id
      ? s.entries.map((e) => (e.id === id ? { ...entry, id } : e))
      : [...s.entries, { ...entry, id }],
  }))
}

export function deleteEntry(id: string) {
  update((s) => ({ ...s, entries: s.entries.filter((e) => e.id !== id) }))
}

/** Settles or un-settles one person's day. Marking the same day twice keeps one record. */
export function markPaid(empId: string, date: string, on: boolean) {
  update((s) => ({
    ...s,
    paid: on
      ? [...s.paid.filter((p) => !(p.empId === empId && p.date === date)), { empId, date, at: new Date().toISOString() }]
      : s.paid.filter((p) => !(p.empId === empId && p.date === date)),
  }))
}

export const openEntry = (entries: Entry[], empId: string) =>
  entries.find((e) => e.empId === empId && e.start && !e.end && e.hours == null)

export function clockIn(empId: string) {
  const now = new Date()
  saveEntry({ empId, date: isoDate(now), start: nowHM(now) })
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
  update((s) => ({
    ...s,
    // like clockOut: a shift clocked out in the same minute it began is dropped
    entries: s.entries.flatMap((e) => (!ids.has(e.id) ? [e] : e.date === today && e.start === end ? [] : [{ ...e, end }])),
  }))
  return live
}

/** Puts entries back exactly as given (Undo): replaces ones that still exist, re-adds deleted ones. */
export function restoreEntries(list: Entry[]) {
  const ids = new Set(list.map((e) => e.id))
  update((s) => ({ ...s, entries: [...s.entries.filter((e) => !ids.has(e.id)), ...list] }))
}

/** Clocking out in the same minute as clocking in is treated as a mis-tap: the empty entry is dropped. */
export function clockOut(entry: Entry) {
  const end = nowHM()
  if (entry.date === isoDate(new Date()) && end === entry.start) deleteEntry(entry.id)
  else saveEntry({ ...entry, end })
}
