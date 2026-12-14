import { isoDate, nowHM } from './dates.ts'
import type { Employee, Entry, Payment, Settings, State, Tombstone } from './types'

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

/**
 * Automatic backups kept on the phone itself: timestamped so the rotation can parse the
 * timestamp from the name and sort newest first, telling the latest from the rest.
 */
export const autoBackupName = (now: Date) =>
  `daftar-auto-${isoDate(now).replaceAll('-', '')}-${nowHM(now).replace(':', '')}${String(now.getSeconds()).padStart(2, '0')}.json`

/** The moment an automatic backup name stamps, or null for any other file. */
export function parseAutoBackupName(name: string): number | null {
  const m = /^daftar-auto-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.json$/.exec(name)
  if (!m) return null
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
  // out-of-range fields roll over in the Date constructor; only a name that reads back as written is real
  const roundTrip = d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] && d.getHours() === +m[4] && d.getMinutes() === +m[5] && d.getSeconds() === +m[6]
  return roundTrip ? d.getTime() : null
}

/** Why a file can't be restored: not a Daftar backup, from a newer app, or cut short or edited. */
export type BackupError = 'notBackup' | 'newer' | 'damaged'
export type ReadBackup = { ok: true; data: State; savedAt: string; employees: number; entries: number } | { ok: false; error: BackupError }

const str = (v: unknown) => typeof v === 'string'
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const opt = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/

const oneOf = (...values: unknown[]) => (v: unknown) => values.includes(v)
/** Checks the fields that are there: older versions had fewer. */
const fields = (v: unknown, checks: Record<string, (v: unknown) => boolean>) =>
  typeof v === 'object' && v !== null && Object.entries(checks).every(([k, check]) => opt((v as Record<string, unknown>)[k], check))
const earlier = (checks: Parameters<typeof fields>[1]) => (v: unknown) =>
  Array.isArray(v) && v.every((x) => fields(x, checks) && DATE.test(x.before))
const PAY = { dayHours: num, rate: num, otMult: num, payBy: oneOf('hour', 'day'), dayRate: num, extraRate: num, shortDay: oneOf('part', 'full'), partHour: oneOf('part', 'full') }
const OWN = { rate: num, dayRate: num }

const isSettings = (s: unknown): s is Settings => fields(s, {
  ...PAY, earlier: earlier(PAY), currency: str, lang: oneOf('en', 'ar'), theme: oneOf('system', 'light', 'dark'), clock: oneOf(12, 24), weekStart: num,
  bizName: str, bizPhone: str, dayStart: str, lateGrace: num, autoOutHrs: num, remindAt: str, empSort: str,
})
const isEmployee = (e: Employee) => str(e?.id) && str(e.name) && fields(e, { ...OWN, earlier: earlier(OWN), phone: str, updatedAt: str })
const isEntry = (e: Entry) =>
  str(e?.id) && str(e.empId) && DATE.test(e.date) &&
  opt(e.start, (v) => str(v) && TIME.test(v as string)) && opt(e.end, (v) => str(v) && TIME.test(v as string)) &&
  opt(e.hours, num) && opt(e.updatedAt, str) && opt(e.keepOpen, (v) => v === true) && (e.start !== undefined || e.hours !== undefined)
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
  if (!Array.isArray(employees) || !Array.isArray(entries) || !Array.isArray(paid) || !Array.isArray(deleted)) {
    return { ok: false, error: 'damaged' }
  }
  if (!isSettings(d.settings) || !employees.every(isEmployee) || !entries.every(isEntry) || !paid.every(isPayment) || !deleted.every(isTombstone)) return { ok: false, error: 'damaged' }
  return {
    ok: true,
    data: { settings: d.settings, employees, entries, paid, deleted } as State,
    savedAt: str(file.savedAt) ? file.savedAt as string : '',
    employees: employees.length,
    entries: entries.length,
  }
}
