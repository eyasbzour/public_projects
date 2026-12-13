import { addHours } from './dates.ts'
import type { Employee, Entry, Payment, Settings } from './types'

export const toMin = (hm: string) => {
  const [h, m] = hm.split(':').map(Number)
  return h * 60 + m
}

/**
 * Minutes of a shift still on the clock, from its start until `now`. A shift open for more than a
 * day is a forgotten clock-out, so it counts nothing until someone fixes it.
 */
export function openMinutes(e: Entry, now: number): number {
  const m = minutesSinceStart(e, now)
  return m >= 0 && m <= 1440 ? m : 0
}

const minutesSinceStart = (e: Entry, now: number) => {
  const [y, mo, d] = e.date.split('-').map(Number)
  return Math.floor((now - (new Date(y, mo - 1, d).getTime() + toMin(e.start!) * 60000)) / 60000)
}

/** On the clock right now: started, not ended, and started less than a day ago. */
export function isLive(e: Entry, now: number) {
  if (!e.start || e.end || e.hours != null) return false
  const m = minutesSinceStart(e, now)
  return m >= 0 && m <= 1440
}

/** Started and not ended: on the clock, or a clock-out someone forgot. */
export const isOpen = (e: Entry) => !!e.start && !e.end && e.hours == null

/**
 * The end "HH:MM" for a shift the auto-close cap has reached: still on the clock, and on it
 * longer than `maxHrs`. Null when the shift is closed, plain hours, not yet started, under
 * the cap, kept open by an Undo, or the cap is a day or more (no end time can hold a day-long
 * shift). The end wraps past midnight like a real overnight clock-out.
 */
export function autoCloseEnd(e: Entry, maxHrs: number, now: number): string | null {
  if (!isOpen(e) || e.keepOpen || !(maxHrs > 0) || maxHrs >= 24) return null
  return minutesSinceStart(e, now) > maxHrs * 60 ? addHours(e.start!, maxHrs) : null
}

/** Minutes from one time to another; an end before the start is on the next day. */
export const minutesBetween = (start: string, end: string) => (toMin(end) - toMin(start) + 1440) % 1440

/** A shift this long is more likely a slip (5 AM for 5 PM) than a real one: the form asks to check it. */
export const LONG_SHIFT = 16 * 60

/**
 * Worked minutes of one entry: its hours, its start to end (an end before the start ran past
 * midnight), or for a shift still on the clock, the time so far. Every screen and export counts
 * through this, so they always agree.
 */
export function entryMinutes(e: Entry, now = Date.now()): number {
  if (e.hours != null) return Math.round(e.hours * 60)
  if (!e.start) return 0
  if (!e.end) return openMinutes(e, now)
  return minutesBetween(e.start, e.end)
}

/** The person's own amount under the current pay type (an hourly rate, or a day wage), if they have one. */
export const ownRate = (emp: Employee, s: Settings) => (s.payBy === 'day' ? emp.dayRate : emp.rate)
/** Everyone's amount under the current pay type: the hourly rate, or the day wage. */
export const defaultRate = (s: Settings) => (s.payBy === 'day' ? s.dayRate : s.rate)
export const rateOf = (emp: Employee, s: Settings) => ownRate(emp, s) ?? defaultRate(s)
/** What one extra hour past the working day pays: a fixed amount on day pay, the rate times the multiplier by the hour. */
export const extraOf = (emp: Employee, s: Settings) => (s.payBy === 'day' ? s.extraRate : rateOf(emp, s) * s.otMult)
/** The label key for a rate: per hour or per day. */
export const perKey = (s: Settings) => (s.payBy === 'day' ? 'emp.perDay' : 'emp.perHour')

const money = (n: number) => Math.round(n * 100) / 100

/**
 * `paid` says the day has been marked paid and `paidAmount` is the money that changed hands then.
 * `changed` means the day's pay no longer matches it: hours were added or edited after paying.
 * `open` means a shift of that day has no end yet, so its pay is still growing.
 */
export type DayRow = {
  date: string; entries: Entry[]; minutes: number; regular: number; overtime: number; pay: number
  paid: boolean; paidAmount: number; changed: boolean; open: boolean
}
/**
 * `paid` is the money already handed over for the days in the period; `remaining` is what is still owed.
 * `rate` is an hour's pay, or a full day's on day pay; `extra` is what one hour past the working day pays.
 */
export type Summary = { days: DayRow[]; minutes: number; regular: number; overtime: number; pay: number; paid: number; remaining: number; rate: number; extra: number }

/**
 * Per-day split: minutes up to the working day are regular, the rest is overtime. By the hour,
 * regular pays the rate and overtime the rate x multiplier. By the day, regular pays the day wage
 * (its share on a shorter day, or all of it when shorter days pay in full) and each extra hour a fixed amount
 * (part of an hour pays its share, or the whole amount when part hours pay in full).
 */
export function summarize(emp: Employee, entries: Entry[], s: Settings, from: string, to: string, payments: Payment[] = [], now = Date.now()): Summary {
  const rate = rateOf(emp, s)
  const extra = extraOf(emp, s)
  const settled = new Map(payments.filter((p) => p.empId === emp.id).map((p) => [p.date, p]))
  const dayCap = Math.round(s.dayHours * 60)
  const byDay = new Map<string, Entry[]>()
  for (const e of entries) {
    if (e.empId !== emp.id || e.date < from || e.date > to) continue
    byDay.set(e.date, [...(byDay.get(e.date) ?? []), e])
  }
  const days = [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, es]): DayRow => {
      const minutes = es.reduce((n, e) => n + entryMinutes(e, now), 0)
      const regular = Math.min(minutes, dayCap)
      const overtime = minutes - regular
      const pay = money(s.payBy === 'day'
        ? (s.shortDay === 'full' ? (minutes > 0 ? rate : 0) : (rate * regular) / dayCap) + (s.partHour === 'full' ? Math.ceil(overtime / 60) : overtime / 60) * extra
        : (regular / 60) * rate + (overtime / 60) * rate * s.otMult)
      const payment = settled.get(date)
      // marks made before the amount was kept (1.1.5 to 1.1.7) count as the day's pay
      const paidAmount = payment ? (payment.amount ?? pay) : 0
      return {
        date, entries: es.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '')), minutes, regular, overtime, pay,
        paid: !!payment, paidAmount, changed: !!payment && paidAmount !== pay,
        open: es.some((e) => e.start && !e.end && e.hours == null),
      }
    })
  const total = (k: 'minutes' | 'regular' | 'overtime' | 'pay' | 'paidAmount') => days.reduce((n, d) => n + d[k], 0)
  const pay = money(total('pay'))
  const paid = money(total('paidAmount'))
  return { days, minutes: total('minutes'), regular: total('regular'), overtime: total('overtime'), pay, paid, remaining: money(pay - paid), rate, extra }
}
