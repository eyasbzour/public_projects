import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from './pay.ts'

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
  const r = summarize(emp, entries, { ...s }, '2026-12-01', '2026-12-31', now)
  assert.equal(r.minutes, (9.5 + 6 + 4 + 4) * 60)
  assert.equal(r.overtime, 90)
  assert.equal(r.pay, 8 * 30 + 1.5 * 45 + 6 * 30 + 4 * 30 + 4 * 30)
  assert.equal(r.days.find((d) => d.date === '2026-12-04')?.minutes, 0)
  assert.equal(r.days.find((d) => d.date === '2026-12-10')?.minutes, 240)
})
