import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarize, autoCloseEnd, daySoFar, openMinutes, payPlan, teamDays } from '../../../src/lib/pay.ts'
import { baseSettings } from '../../helpers/state.ts'

test('splits each day into regular and overtime, honours own rate, overnight and open shifts', () => {
  const s = baseSettings({ rate: 20 })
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
  const s = baseSettings({ rate: 10 })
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
  const s = baseSettings({ dayHours: 8.5, rate: 20, payBy: 'day', dayRate: 85, extraRate: 10 })
  const now = new Date(2026, 11, 10, 12, 0).getTime()
  const entries = [
    { id: '1', empId: 'a', date: '2026-12-01', hours: 8.5 }, // a full day: 85
    { id: '2', empId: 'a', date: '2026-12-02', hours: 10 }, // a full day and 1.5 extra hours: 85 + 15
    { id: '3', empId: 'a', date: '2026-12-03', hours: 4.25 }, // half a day: 42.5, or 85 in full
    { id: '4', empId: 'a', date: '2026-12-04', start: '09:00' }, // forgotten clock-out: no pay either way
  ]
  const part = summarize({ id: 'a', name: 'Rami' }, entries, s, '2026-12-01', '2026-12-31', [], now)
  assert.deepEqual(part.days.map((d) => d.pay), [85, 100, 42.5, 0])
  assert.deepEqual(part.by.map((b) => [b.rate, b.extra]), [[85, 10]])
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
  assert.equal(autoCloseEnd({ ...open('08:00'), keepOpen: true }, 3, now), null) // its auto-close was undone
  assert.equal(autoCloseEnd({ ...open('08:00'), end: '10:00' }, 3, now), null) // already closed
  assert.equal(autoCloseEnd({ id: 'x', empId: 'a', date: '2026-12-10', hours: 9 }, 3, now), null) // plain hours
  assert.equal(autoCloseEnd(open('23:00'), 3, now), null) // starts later today
  assert.equal(autoCloseEnd(open('08:00', '2026-12-09'), 24, now), null) // a day-long cap has no end time to hold it
  assert.equal(autoCloseEnd(open('08:00', '2026-12-09'), 48, now), null)
})

test('a raise counts from the day it is made, and the days before it keep the old pay', () => {
  const emp = { id: 'a', name: 'Rami' }
  const entries = ['2026-12-01', '2026-12-10', '2026-12-11'].map((date) => ({ id: date, empId: 'a', date, hours: 10 }))
  const old = { dayHours: 8, rate: 10, otMult: 1.5, payBy: 'hour', dayRate: 0, extraRate: 0, shortDay: 'part', partHour: 'part' } as const
  const s = baseSettings({ rate: 20, dayHours: 9, earlier: [{ ...old, before: '2026-12-10' }] })
  const r = summarize(emp, entries, s, '2026-12-01', '2026-12-31')
  assert.deepEqual(r.days.map((d) => [d.pay, d.overtime]), [[8 * 10 + 2 * 15, 120], [9 * 20 + 30, 60], [9 * 20 + 30, 60]])
  assert.deepEqual(r.by.map((b) => [b.rate, b.extra]), [[10, 15], [20, 30]])

  // a person's own raise, apart from everyone's
  const own = { ...emp, rate: 50, earlier: [{ rate: 40, before: '2026-12-11' }] }
  assert.deepEqual(summarize(own, entries, s, '2026-12-01', '2026-12-31').by.map((b) => b.rate), [40, 50])
  // days logged before any rate was set still get the first one
  const unset = baseSettings({ rate: 20, earlier: [{ ...old, rate: 0, before: '2026-12-10' }] })
  assert.equal(summarize(emp, entries, unset, '2026-12-01', '2026-12-01').pay, 8 * 20 + 2 * 30)
})

test('what can be settled: finished days unpaid or changed, and nobody is asked for money back', () => {
  const s = baseSettings({ rate: 10 })
  const now = new Date(2026, 11, 10, 12, 0).getTime()
  const at = '2026-12-05T10:00:00.000Z'
  const entries = [
    { id: '1', empId: 'a', date: '2026-12-01', hours: 8 }, // paid 100: 20 too much
    { id: '2', empId: 'a', date: '2026-12-02', hours: 5 }, // unpaid: 50
    { id: '3', empId: 'a', date: '2026-12-03', hours: 5 }, // paid as it is
    { id: '4', empId: 'a', date: '2026-12-10', start: '10:00' }, // still growing
  ]
  const paid = [{ empId: 'a', date: '2026-12-01', at, amount: 100 }, { empId: 'a', date: '2026-12-03', at, amount: 50 }]
  const days = summarize({ id: 'a', name: 'Huda' }, entries, s, '2026-12-01', '2026-12-31', paid, now).days
  assert.deepEqual(days.map((d) => [d.owed, d.settle]), [[-20, 'ready'], [50, 'ready'], [0, null], [20, 'growing']])
  const huda = { id: 'a', name: 'Huda' }, sami = { id: 'b', name: 'Sami' }
  const state = { settings: s, paid, entries: [...entries, { id: '5', empId: 'b', date: '2026-12-02', hours: 4 }] }
  assert.deepEqual(payPlan('pay', [huda, sami], state), {
    days: [{ empId: 'a', date: '2026-12-01', amount: 80 }, { empId: 'a', date: '2026-12-02', amount: 50 }, { empId: 'b', date: '2026-12-02', amount: 40 }],
    people: 2, amount: 70, outside: null,
  })
  // one day only: someone paid too much for it has nothing to settle, and what it leaves out is said
  const first = payPlan('pay', [huda, sami], state, { from: '2026-12-01', to: '2026-12-01' })
  assert.deepEqual(first, { days: [], people: 0, amount: 0, outside: { days: 3, amount: 70 } })
  const clear = payPlan('unpay', [huda, sami], state, { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(clear.days, [{ empId: 'a', date: '2026-12-01', amount: null }, { empId: 'a', date: '2026-12-03', amount: null }])
  // the team's day is paid once nobody is owed for it
  const team = teamDays([huda, sami].map((e) => summarize(e, state.entries, s, '2026-12-01', '2026-12-09', paid, now)))
  assert.deepEqual([...team].map(([date, d]) => [date, d.minutes, d.paid]), [['2026-12-01', 480, true], ['2026-12-02', 540, false], ['2026-12-03', 300, true]])
})

test('a running shift counts by the clock on the wall, also on the days the clocks change', () => {
  const zone = process.env.TZ
  process.env.TZ = 'Asia/Jerusalem'
  try {
    for (const date of ['2027-03-26', '2027-10-31', '2027-06-01']) {
      const noon = new Date(`${date}T12:00:00`).getTime()
      assert.equal(openMinutes({ id: '1', empId: 'a', date, start: '00:30' }, noon), 11.5 * 60, date)
    }
  } finally {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  }
})

test('a day so far: the running shift, the last one ended, and late past the grace period only', () => {
  const s = baseSettings({ dayStart: '08:00', lateGrace: 5 }), now = new Date(2026, 11, 10, 12, 0), date = '2026-12-10'
  const on = { id: '1', empId: 'a', date, start: '08:05' }, ended = { id: '2', empId: 'a', date, start: '06:00', end: '07:00' }
  assert.deepEqual(daySoFar('a', [on], s, now), { open: on, last: undefined, minutes: 235, late: 0 })
  assert.equal(daySoFar('a', [{ ...on, start: '08:06' }], s, now).late, 6)
  // a second shift isn't a late start, and one from last night counts in full
  assert.deepEqual(daySoFar('a', [{ ...on, start: '09:00' }, ended], s, now), { open: { ...on, start: '09:00' }, last: ended, minutes: 240, late: 0 })
  assert.equal(daySoFar('a', [{ ...on, date: '2026-12-09', start: '22:00' }], s, now).minutes, 14 * 60)
})
