import { test } from 'node:test'
import assert from 'node:assert/strict'
import { widgetSnapshot, widgetStrings } from '../../../src/lib/widget.ts'
import { employee, entry, makeState } from '../../helpers/state.ts'

const sub = { none: 'No one on the clock', many: '{n} on the clock', out: 'Out', undo: 'Undo', failed: '', am: 'AM', pm: 'PM' }
const now = new Date(2026, 11, 10, 12, 0) // 10 Dec 2026, 12:00 local

test('only live (open, started within a day) entries are on the clock, with name and since', () => {
  const state = makeState({
    employees: [employee({ id: 'a', name: 'Rami' }), employee({ id: 'b', name: 'Huda' }), employee({ id: 'c', name: 'Sami' })],
    entries: [
      entry({ id: '1', empId: 'a', date: '2026-12-10', start: '08:00' }), // live
      entry({ id: '2', empId: 'b', date: '2026-12-10', start: '09:00', end: '11:00' }), // closed
      entry({ id: '3', empId: 'b', date: '2026-12-10', hours: 4 }), // plain hours
      entry({ id: '4', empId: 'c', date: '2026-12-08', start: '08:00' }), // open for 2 days: forgotten, not live
      entry({ id: '5', empId: 'c', date: '2026-12-09', start: '13:00' }), // live (23h ago)
      entry({ id: '6', empId: 'a', date: '2026-12-10', start: '13:00' }), // starts later today
    ],
  })
  const snap = widgetSnapshot(state, sub, now)
  assert.deepEqual(snap.onClock, [
    { id: '1', empId: 'a', name: 'Rami', since: '8:00\u00A0AM' },
    { id: '5', empId: 'c', name: 'Sami', since: '1:00\u00A0PM' },
  ])
  assert.equal(snap.updatedAt, now.toISOString())
})

test('an entry for an unknown employee shows as ?', () => {
  const state = makeState({
    settings: { clock: 24 },
    employees: [employee({ id: 'a', name: 'Rami' })],
    entries: [entry({ id: '1', empId: 'ghost', date: '2026-12-10', start: '08:00' })],
  })
  assert.deepEqual(widgetSnapshot(state, sub, now).onClock, [{ id: '1', empId: 'ghost', name: '?', since: '08:00' }])
})

test('the localized sub patterns pass through unchanged, placeholders and all', () => {
  const state = makeState({ settings: { lang: 'ar' } })
  const arSub = widgetStrings(state)
  assert.deepEqual(arSub, { none: 'لا أحد في الدوام', many: '{n} في الدوام', out: 'خروج', undo: 'تراجع', failed: 'تعذّر الحفظ. افتح دفتر وسجّل من هناك.', am: 'ص', pm: 'م' })
  const snap = widgetSnapshot(state, arSub, now)
  assert.deepEqual([snap.subNone, snap.subMany, snap.out, snap.undo, snap.failed, snap.am, snap.pm], Object.values(arSub))
  assert.deepEqual(snap.onClock, [])
})

test('on a 24-hour clock there are no half-day marks', () => {
  const { am, pm } = widgetStrings(makeState({ settings: { clock: 24 } }))
  assert.deepEqual([am, pm], ['', ''])
})

test('an open entry exactly a day old is still live; older is not', () => {
  const state = makeState({
    employees: [employee({ id: 'a', name: 'Rami' })],
    entries: [entry({ id: '1', empId: 'a', date: '2026-12-09', start: '12:00' })],
  })
  assert.equal(widgetSnapshot(state, sub, now).onClock.length, 1) // exactly 1440 minutes
  assert.equal(widgetSnapshot(state, sub, new Date(2026, 11, 10, 12, 1)).onClock.length, 0)
})
