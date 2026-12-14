import { addHours, isoDate } from './dates.ts'
import type { Earlier, Employee, Entry, OwnRates, Payment, PayRules, Settings, State } from './types'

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

/**
 * By the clock on the wall, as a finished shift counts and as the Android side does
 * (CapWorkerLogic.compute): on the days the clocks change, real time would be an hour off from both.
 */
const minutesSinceStart = (e: Entry, now: number) => {
  const [y, mo, d] = e.date.split('-').map(Number), at = new Date(now)
  return (Date.UTC(at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()) - Date.UTC(y, mo - 1, d)) / 60000 - toMin(e.start!)
}

/** On the clock right now: started, not ended, and started less than a day ago. */
export function isLive(e: Entry, now: number) {
  if (!isOpen(e)) return false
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
export const ownRate = (emp: OwnRates, s: PayRules) => (s.payBy === 'day' ? emp.dayRate : emp.rate)
/** Everyone's amount under the current pay type: the hourly rate, or the day wage. */
export const defaultRate = (s: PayRules) => (s.payBy === 'day' ? s.dayRate : s.rate)
export const rateOf = (emp: OwnRates, s: PayRules) => ownRate(emp, s) ?? defaultRate(s)
/** What one extra hour past the working day pays: a fixed amount on day pay, the rate times the multiplier by the hour. */
const extraOf = (emp: OwnRates, s: PayRules) => (s.payBy === 'day' ? s.extraRate : rateOf(emp, s) * s.otMult)
/** The label key for a rate: per hour or per day. */
export const perKey = (s: Pick<PayRules, 'payBy'>) => (s.payBy === 'day' ? 'emp.perDay' : 'emp.perHour')

export const payRules = ({ dayHours, rate, otMult, payBy, dayRate, extraRate, shortDay, partHour }: PayRules): PayRules =>
  ({ dayHours, rate, otMult, payBy, dayRate, extraRate, shortDay, partHour })
export const ownRates = ({ rate, dayRate }: OwnRates): OwnRates => ({ rate, dayRate })

/**
 * The earlier pay to keep after a change made `today`: a new rate counts from the day it is set, so
 * the days before it need the old one. Changes made on one day are one change, and none if the day
 * ends where it began. When nothing is `logged` before today there is nothing to keep it for.
 */
export function keepEarlier<T extends object>(earlier: Earlier<T>[] = [], was: T, now: T, today: string, logged: boolean): Earlier<T>[] | undefined {
  const last = earlier.at(-1)
  const again = last && last.before >= today
  const kept = again ? last : { ...was, before: today }
  const rest = again ? earlier.slice(0, -1) : earlier
  const changed = (Object.keys(now) as (keyof T)[]).some((k) => kept[k] !== now[k])
  const next = changed && logged ? [...rest, kept] : rest
  return next.length ? next : undefined
}

/** What one person's pay goes by: the rules, an hour's pay (a full day's on day pay), and what one hour past the working day pays. */
export type PayBasis = { rules: PayRules; rate: number; extra: number }

/**
 * What one person's pay went by on a day. Days from before any rate was set go by the first one
 * that was, so setting it late still fills them in.
 */
export function payOn(emp: Employee, s: Settings, date: string): PayBasis {
  const rules: PayRules = s.earlier?.find((x) => date < x.before) ?? s
  const own: OwnRates = emp.earlier?.find((x) => date < x.before) ?? emp
  const rate = rateOf(own, rules)
  if (!rate && ownRate(own, rules) == null) {
    const next = [...(s.earlier ?? []), ...(emp.earlier ?? [])].map((x) => x.before).filter((b) => b > date).sort()[0]
    if (next) return payOn(emp, s, next)
  }
  return { rules, rate, extra: extraOf(own, rules) }
}

const money = (n: number) => Math.round(n * 100) / 100

/**
 * `paid` says the day has been marked paid and `paidAmount` is the money that changed hands then.
 * `changed` means the day's pay no longer matches it: hours were added or edited after paying.
 * `owed` is what is still to be paid for the day, below zero when too much was.
 * `open` means a shift of that day has no end yet, so its pay is still growing.
 * `settle` is null when nothing is left to settle, 'ready' when the day is unpaid or changed since it
 * was paid, and 'growing' when it is that but still open, so it can't be settled yet.
 */
export type DayRow = {
  date: string; entries: Entry[]; minutes: number; regular: number; overtime: number; pay: number
  by: PayBasis; paid: boolean; paidAmount: number; owed: number; changed: boolean; open: boolean; settle: 'ready' | 'growing' | null
}
/**
 * `paid` is the money already handed over for the days in the period; `remaining` is what is still owed.
 * `by` is what pay went by, in order: one, unless it changed within the period.
 */
export type Summary = { days: DayRow[]; minutes: number; regular: number; overtime: number; pay: number; paid: number; remaining: number; by: PayBasis[] }

/**
 * Per-day split: minutes up to the working day are regular, the rest is overtime. By the hour,
 * regular pays the rate and overtime the rate x multiplier. By the day, regular pays the day wage
 * (its share on a shorter day, or all of it when shorter days pay in full) and each extra hour a fixed amount
 * (part of an hour pays its share, or the whole amount when part hours pay in full).
 */
export function summarize(emp: Employee, entries: Entry[], s: Settings, from: string, to: string, payments: Payment[] = [], now = Date.now()): Summary {
  const settled = new Map(payments.filter((p) => p.empId === emp.id).map((p) => [p.date, p]))
  const byDay = new Map<string, Entry[]>()
  for (const e of entries) {
    if (e.empId !== emp.id || e.date < from || e.date > to) continue
    byDay.set(e.date, [...(byDay.get(e.date) ?? []), e])
  }
  const days = [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, es]): DayRow => {
      const by = payOn(emp, s, date)
      const { rules, rate, extra } = by
      const dayCap = Math.round(rules.dayHours * 60)
      const minutes = es.reduce((n, e) => n + entryMinutes(e, now), 0)
      const regular = Math.min(minutes, dayCap)
      const overtime = minutes - regular
      const pay = money(rules.payBy === 'day'
        ? (rules.shortDay === 'full' ? (minutes > 0 ? rate : 0) : (rate * regular) / dayCap) + (rules.partHour === 'full' ? Math.ceil(overtime / 60) : overtime / 60) * extra
        : (regular / 60) * rate + (overtime / 60) * rate * rules.otMult)
      const payment = settled.get(date)
      // marks made before the amount was kept (1.1.5 to 1.1.7) count as the day's pay
      const paidAmount = payment ? (payment.amount ?? pay) : 0
      const paid = !!payment, changed = paid && paidAmount !== pay, open = es.some(isOpen)
      return {
        date, entries: es.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '')), minutes, regular, overtime, pay,
        by, paid, paidAmount, owed: money(pay - paidAmount), changed, open, settle: paid && !changed ? null : open ? 'growing' : 'ready',
      }
    })
  const total = (k: 'minutes' | 'regular' | 'overtime' | 'pay' | 'paidAmount') => days.reduce((n, d) => n + d[k], 0)
  const pay = money(total('pay'))
  const paid = money(total('paidAmount'))
  const by = [...days.map((d) => d.by), payOn(emp, s, to)]
    .filter((b, i, all) => !i || b.rules.payBy !== all[i - 1].rules.payBy || b.rate !== all[i - 1].rate || b.extra !== all[i - 1].extra)
  return { days, minutes: total('minutes'), regular: total('regular'), overtime: total('overtime'), pay, paid, remaining: money(pay - paid), by }
}

/** The days paying someone now would settle. None when days paid too much outweigh what they are still owed. */
function daysToSettle(days: DayRow[]): DayRow[] {
  const due = days.filter((d) => d.settle === 'ready')
  return owedFor(due) < 0 ? [] : due
}
const owedFor = (days: DayRow[]) => money(days.reduce((n, d) => n + d.owed, 0))

/**
 * `days` is what to mark, each at its amount, or null to clear it, as markPaid takes them. `people` is
 * how many have any, and `amount` what they come to. `outside` is owed on days the period leaves out.
 */
export type PayPlan = { days: { empId: string; date: string; amount: number | null }[]; people: number; amount: number; outside: { days: number; amount: number } | null }

/** What paying these people would settle, or clearing their paid marks would clear: in the period, or ever without one. */
export function payPlan(kind: 'pay' | 'unpay', people: Employee[], { entries, settings, paid }: Pick<State, 'entries' | 'settings' | 'paid'>, period?: { from: string; to: string }): PayPlan {
  const daysIn = (from: string, to: string) => people.flatMap((e) => {
    const { days } = summarize(e, entries, settings, from, to, paid)
    return (kind === 'pay' ? daysToSettle(days) : days.filter((d) => d.paid)).map((d) => ({ ...d, empId: e.id }))
  })
  const ever = kind === 'pay' || !period ? daysIn('0000-01-01', '9999-12-31') : []
  const days = period ? daysIn(period.from, period.to) : ever
  const amount = owedFor(days)
  const outside = { days: ever.length - days.length, amount: money(owedFor(ever) - amount) }
  return {
    days: days.map(({ empId, date, pay }) => ({ empId, date, amount: kind === 'pay' ? pay : null })),
    people: new Set(days.map((d) => d.empId)).size,
    amount,
    outside: outside.days > 0 && outside.amount > 0 ? outside : null,
  }
}

/** Several people's figures added up. */
export function teamTotal(sums: Summary[]) {
  const total = (k: 'minutes' | 'regular' | 'overtime' | 'pay' | 'paid' | 'remaining') => sums.reduce((n, r) => n + r[k], 0)
  return { minutes: total('minutes'), regular: total('regular'), overtime: total('overtime'), pay: money(total('pay')), paid: money(total('paid')), remaining: money(total('remaining')) }
}

/** Several people's days together. A day counts as paid once nobody who worked it is owed anything for it. */
export function teamDays(sums: Summary[]) {
  const all = new Map<string, { minutes: number; overtime: boolean; paid: boolean }>()
  for (const d of sums.flatMap((r) => r.days)) {
    const cur = all.get(d.date) ?? { minutes: 0, overtime: false, paid: true }
    all.set(d.date, { minutes: cur.minutes + d.minutes, overtime: cur.overtime || d.overtime > 0, paid: cur.paid && d.paid && d.owed <= 0 })
  }
  return all
}

/**
 * Someone's day so far. `open` is the shift they are on, which can have started yesterday; `last` the
 * latest timed shift already ended today; `late` the minutes past the start of work that today's first
 * shift began, while they are on it, or 0 within the grace period.
 */
export function daySoFar(empId: string, entries: Entry[], s: Settings, now: Date) {
  const today = isoDate(now), mine = entries.filter((e) => e.empId === empId)
  const open = mine.find(isOpen)
  const timed = mine.filter((e) => e.date === today && e.start).sort((a, b) => a.start!.localeCompare(b.start!))
  const late = s.dayStart && open && open === timed[0] ? toMin(open.start!) - toMin(s.dayStart) : 0
  return {
    open,
    last: timed.filter((e) => e.end).at(-1),
    minutes: mine.filter((e) => e.date === today || e === open).reduce((n, e) => n + entryMinutes(e, now.getTime()), 0),
    late: late > s.lateGrace ? late : 0,
  }
}
