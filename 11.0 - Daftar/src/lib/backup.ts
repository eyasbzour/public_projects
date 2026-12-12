import type { Employee, Entry, Payment, State, Tombstone } from './types'

/**
 * A backup is the whole notebook in one JSON file: settings, people, every entry and paid mark.
 * `format` goes up only when the shape changes in a way an older app can't read.
 */
const FORMAT = 1

export type BackupFile = { app: 'daftar'; format: number; savedAt: string; version: string; data: State }

export function backupJson(state: State, version: string, now = new Date()) {
  const file: BackupFile = { app: 'daftar', format: FORMAT, savedAt: now.toISOString(), version, data: state }
  return JSON.stringify(file, null, 1)
}

export const backupName = (date: string) => `daftar-backup-${date}.json`

/** Why a file can't be restored: not a Daftar backup, from a newer app, or cut short or edited. */
export type BackupError = 'notBackup' | 'newer' | 'damaged'
export type ReadBackup = { ok: true; data: State; savedAt: string; employees: number; entries: number } | { ok: false; error: BackupError }

const str = (v: unknown) => typeof v === 'string'
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const opt = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/

const isEmployee = (e: Employee) => str(e?.id) && str(e.name) && opt(e.phone, str) && opt(e.rate, num) && opt(e.dayRate, num) && opt(e.updatedAt, str)
const isEntry = (e: Entry) =>
  str(e?.id) && str(e.empId) && DATE.test(e.date) &&
  opt(e.start, (v) => str(v) && TIME.test(v as string)) && opt(e.end, (v) => str(v) && TIME.test(v as string)) &&
  opt(e.hours, num) && opt(e.updatedAt, str) && (e.start !== undefined || e.hours !== undefined)
const isPayment = (p: Payment) => str(p?.empId) && DATE.test(p.date) && str(p.at) && opt(p.amount, num)
const isTombstone = (d: Tombstone) => ['employee', 'entry', 'paid'].includes(d?.kind) && str(d.id) && str(d.at)

/** Checks every record before anything is replaced, so a bad file changes nothing. */
export function readBackup(text: string): ReadBackup {
  let file: Partial<BackupFile>
  try { file = JSON.parse(text) } catch { return { ok: false, error: 'notBackup' } }
  if (!file || file.app !== 'daftar' || typeof file.data !== 'object' || !file.data) return { ok: false, error: 'notBackup' }
  if (!num(file.format) || (file.format as number) > FORMAT) return { ok: false, error: 'newer' }
  const d = file.data as Partial<State>
  // paid marks and deletion notes came later: a backup from before them has none
  const employees = d.employees, entries = d.entries, paid = d.paid ?? [], deleted = d.deleted ?? []
  if (!Array.isArray(employees) || !Array.isArray(entries) || !Array.isArray(paid) || !Array.isArray(deleted) || typeof d.settings !== 'object') {
    return { ok: false, error: 'damaged' }
  }
  if (!employees.every(isEmployee) || !entries.every(isEntry) || !paid.every(isPayment) || !deleted.every(isTombstone)) return { ok: false, error: 'damaged' }
  return {
    ok: true,
    data: { settings: d.settings, employees, entries, paid, deleted } as State,
    savedAt: str(file.savedAt) ? file.savedAt as string : '',
    employees: employees.length,
    entries: entries.length,
  }
}
