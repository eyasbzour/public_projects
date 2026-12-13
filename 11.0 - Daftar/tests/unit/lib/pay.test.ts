import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarize, autoCloseEnd } from '../../../src/lib/pay.ts'

test('splits each day into regular and overtime, honours own rate, overnight and open shifts', () => {
  const s = { dayHours: 8, rate: 20, otMult: 1.5, currency: 'ILS', lang: 'en', theme: 'system', weekStart: 0 } as const
  const emp = { id: 'a', name: 'Rami', rate: 30 }
  const now = new Date(2026, 11, 10, 12, 0).getTime() // 10 Dec 2026, 12:00
  const entries = [
    { id: '1', empId: 'a', date: '2026-12-01', start: '08:00', end: '12:00' },
    { id: '2', empId: 'a', date: '2026-12-01', start: '13:00', end: '18:30' }, // 9.5h day: 1.5h OT
    { id: '3', empId: 'a', date: '2026-12-02', hours: 6 },
    { id: '4', empId: 'a', date: '2026-12-03', start: '22:00', end: '02:00' }, // overnight 4h
    { id: '5', empId: 'a', date: '2026-12-04', start: '09:00' }, // open for days: forgotten clock-out, counts 0
    { id: '6', empId: 'a', date: '2026-12-10', start: '08:00' }, // on the clock now: 4h so far
    { id: '7', empId: 'a', date: '2026-11-30', hours: 8 }, // outside period
    { id: '8', empId: 'b', date: '2026-12-01', hours: 8 }, // someone else
  ]
  const r = summarize(emp, entries, { ...s }, '2026-12-01', '2026-12-31', [], now)
  assert.equal(r.minutes, (9.5 + 6 + 4 + 4) * 60)
  assert.equal(r.overtime, 90)
  assert.equal(r.pay, 8 * 30 + 1.5 * 45 + 6 * 30 + 4 * 30 + 4 * 30)
  assert.equal(r.days.find((d) => d.date === '2026-12-04')?.minutes, 0)
  assert.equal(r.days.find((d) => d.date === '2026-12-10')?.minutes, 240)
})

test('paid days keep the amount they were paid at, and a later change shows', () => {
  const s = { dayHours: 8, rate: 10, otMult: 1.5, currency: 'ILS', lang: 'en', theme: 'system', weekStart: 0 } as const
  const emp = { id: 'a', name: 'Huda' }
  const now = new Date(2026, 11, 10, 12, 0).getTime()
  const entries = [
    { id: '1', empId: 'a', date: '2026-12-01', hours: 8 }, // 80, paid 80
    { id: '2', empId: 'a', date: '2026-12-02', hours: 9 }, // 95 now, paid 80 before an hour was added
    { id: '3', empId: 'a', date: '2026-12-03', hours: 4 }, // 40, marked by 1.1.5-1.1.7 without an amount
    { id: '4', empId: 'a', date: '2026-12-04', hours: 2 }, // 20, not paid
    { id: '5', empId: 'a', date: '2026-12-10', start: '10:00' }, // on the clock: 2h so far
  ]
  const at = '2026-12-05T10:00:00.000Z'
  const payments = [
    { empId: 'a', date: '2026-12-01', at, amount: 80 },
    { empId: 'a', date: '2026-12-02', at, amount: 80 },
    { empId: 'a', date: '2026-12-03', at },
    { empId: 'a', date: '2026-12-09', at, amount: 50 }, // a day with no time: not counted
    { empId: 'b', date: '2026-12-04', at, amount: 20 }, // someone else's
  ]
  const r = summarize(emp, entries, { ...s }, '2026-12-01', '2026-12-31', payments, now)
  const day = (d: string) => r.days.find((x) => x.date === d)!
  assert.deepEqual([day('2026-12-01').paid, day('2026-12-01').changed], [true, false])
  assert.deepEqual([day('2026-12-02').paidAmount, day('2026-12-02').pay, day('2026-12-02').changed], [80, 95, true])
  assert.deepEqual([day('2026-12-03').paidAmount, day('2026-12-03').changed], [40, false])
  assert.deepEqual([day('2026-12-04').paid, day('2026-12-04').paidAmount], [false, 0])
  assert.equal(day('2026-12-10').open, true)
  assert.equal(day('2026-12-01').open, false)
  assert.equal(r.pay, 80 + 95 + 40 + 20 + 20)
  assert.equal(r.paid, 80 + 80 + 40)
  assert.equal(r.remaining, 15 + 20 + 20)
})

test('day pay: a day wage for the working day, a fixed amount per extra hour, shorter days in part or in full', () => {
  const s = { dayHours: 8.5, rate: 20, otMult: 1.5, payBy: 'day', dayRate: 85, extraRate: 10, shortDay: 'part', currency: 'ILS', lang: 'en', theme: 'system', weekStart: 0 } as const
  const now = new Date(2026, 11, 10, 12, 0).getTime()
  const entries = [
    { id: '1', empId: 'a', date: '2026-12-01', hours: 8.5 }, // a full day: 85
    { id: '2', empId: 'a', date: '2026-12-02', hours: 10 }, // a full day and 1.5 extra hours: 85 + 15
    { id: '3', empId: 'a', date: '2026-12-03', hours: 4.25 }, // half a day: 42.5, or 85 in full
    { id: '4', empId: 'a', date: '2026-12-04', start: '09:00' }, // forgotten clock-out: no pay either way
  ]
  const part = summarize({ id: 'a', name: 'Rami' }, entries, s, '2026-12-01', '2026-12-31', [], now)
  assert.deepEqual(part.days.map((d) => d.pay), [85, 100, 42.5, 0])
  assert.deepEqual([part.rate, part.extra], [85, 10])
  const full = summarize({ id: 'a', name: 'Rami', rate: 50, dayRate: 90 }, entries, { ...s, shortDay: 'full' }, '2026-12-01', '2026-12-31', [], now)
  assert.deepEqual(full.days.map((d) => d.pay), [90, 105, 90, 0]) // own day wage; the own hourly rate is not used
  const wholeHours = summarize({ id: 'a', name: 'Rami' }, entries, { ...s, partHour: 'full' }, '2026-12-01', '2026-12-31', [], now)
  assert.equal(wholeHours.days[1].pay, 85 + 2 * 10) // 1.5 extra hours: the started second hour pays in full
})

test('auto clock-out: closes at the cap, wraps overnight, leaves the rest alone', () => {
  const now = new Date(2026, 11, 10, 12, 0).getTime() // 10 Dec 2026, 12:00
  const open = (start: string, date = '2026-12-10') => ({ id: 'x', empId: 'a', date, start })
  assert.equal(autoCloseEnd(open('08:00'), 12, now), null) // 4h so far, under the cap
  assert.equal(autoCloseEnd(open('08:00'), 3, now), '11:00') // 4h over a 3h cap: closed at 3h
  assert.equal(autoCloseEnd(open('22:00', '2026-12-09'), 4, now), '02:00') // overnight wraps
  assert.equal(autoCloseEnd(open('08:00'), 0, now), null) // cap off
  assert.equal(autoCloseEnd({ ...open('08:00'), end: '10:00' }, 3, now), null) // already closed
  assert.equal(autoCloseEnd({ id: 'x', empId: 'a', date: '2026-12-10', hours: 9 }, 3, now), null) // plain hours
  assert.equal(autoCloseEnd(open('23:00'), 3, now), null) // starts later today
  assert.equal(autoCloseEnd(open('08:00', '2026-12-09'), 24, now), null) // a day-long cap has no end time to hold it
  assert.equal(autoCloseEnd(open('08:00', '2026-12-09'), 48, now), null)
})
