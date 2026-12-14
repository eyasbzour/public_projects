export type Lang = 'en' | 'ar'
export type Theme = 'system' | 'light' | 'dark'
/** Employees list order: by name, by pay in the chosen period (highest first), or by who worked last. */
export type EmpSort = 'name' | 'pay' | 'recent'
/** Pay by the hour (rate, overtime at rate x multiplier) or by the day (a day wage, a fixed amount per extra hour). */
export type PayBy = 'hour' | 'day'

/** Everything a day's pay is worked out from, but the person's own rate. */
export type PayRules = {
  dayHours: number
  rate: number
  otMult: number
  payBy: PayBy
  dayRate: number // the wage for a full working day of dayHours
  extraRate: number // on day pay, the fixed amount for each hour past dayHours
  shortDay: 'part' | 'full' // on day pay, a shorter day pays its share of the day wage, or all of it
  partHour: 'part' | 'full' // on day pay, part of an extra hour pays its share of the extra hour pay, or all of it
}
/**
 * Pay as it was for the days before `before`, kept when it changes so those days are still worked
 * out from it. Lists of these run oldest first; after the last one, the current pay applies.
 */
export type Earlier<T> = T & { before: string }

export type Settings = PayRules & {
  earlier?: Earlier<PayRules>[]
  currency: string
  lang: Lang
  theme: Theme
  weekStart: number // 0 = Sunday ... 6 = Saturday, as Date.getDay()
  dayStart: string // "HH:MM" when work usually starts, or '' for no set start: time pickers open there, and later clock-ins show as late
  lateGrace: number // minutes after dayStart before a clock-in counts as late
  clock: 12 | 24 // how times are shown and picked; stored as "HH:MM" either way
  empSort: EmpSort // the order of the Employees list
  bizName: string // printed at the top of exports, or '' for a plain report
  bizPhone: string
  autoOutHrs: number // 0 = off; a shift on the clock longer than this closes at this many hours
  remindAt: string // "HH:MM" to be reminded who is still on the clock, or '' for no reminder
}

/** `updatedAt` (ISO time) is set on every save, so merging two phones can tell which version is newer. */
/** `rate` is an own hourly rate and `dayRate` an own day wage; each one is used under its pay type. */
export type OwnRates = { rate?: number; dayRate?: number }
export type Employee = OwnRates & { id: string; name: string; phone?: string; earlier?: Earlier<OwnRates>[]; updatedAt?: string }

/**
 * One stretch of work. Either start+end (end missing = still clocked in) or a plain hours figure.
 * `keepOpen` marks a shift put back on the clock past the auto-close limit, so it isn't closed again.
 */
export type Entry = { id: string; empId: string; date: string; start?: string; end?: string; hours?: number; keepOpen?: true; updatedAt?: string }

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
