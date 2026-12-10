import type { Employee, Entry, Payment, Settings } from './store'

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

/**
 * Worked minutes of one entry: its hours, its start to end (an end before the start ran past
 * midnight), or for a shift still on the clock, the time so far. Every screen and export counts
 * through this, so they always agree.
 */
export function entryMinutes(e: Entry, now = Date.now()): number {
  if (e.hours != null) return Math.round(e.hours * 60)
  if (!e.start) return 0
  if (!e.end) return openMinutes(e, now)
  const m = toMin(e.end) - toMin(e.start)
  return m < 0 ? m + 1440 : m
}

export const rateOf = (emp: Employee, s: Settings) => emp.rate ?? s.rate

const money = (n: number) => Math.round(n * 100) / 100

export type DayRow = { date: string; entries: Entry[]; minutes: number; regular: number; overtime: number; pay: number; paid: boolean }
/** `paid` is the money of the days marked as paid; `remaining` is what is still owed. */
export type Summary = { days: DayRow[]; minutes: number; regular: number; overtime: number; pay: number; paid: number; remaining: number; rate: number }

/** Per-day split: minutes up to the working day are regular, the rest is overtime at rate x multiplier. */
export function summarize(emp: Employee, entries: Entry[], s: Settings, from: string, to: string, now = Date.now(), payments: Payment[] = []): Summary {
  const rate = rateOf(emp, s)
  const settled = new Set(payments.filter((p) => p.empId === emp.id).map((p) => p.date))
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
      const pay = money((regular / 60) * rate + (overtime / 60) * rate * s.otMult)
      return { date, entries: es.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '')), minutes, regular, overtime, pay, paid: settled.has(date) }
    })
  const total = (k: 'minutes' | 'regular' | 'overtime' | 'pay') => days.reduce((n, d) => n + d[k], 0)
  const pay = money(total('pay'))
  const paid = money(days.filter((d) => d.paid).reduce((n, d) => n + d.pay, 0))
  return { days, minutes: total('minutes'), regular: total('regular'), overtime: total('overtime'), pay, paid, remaining: money(pay - paid), rate }
}
