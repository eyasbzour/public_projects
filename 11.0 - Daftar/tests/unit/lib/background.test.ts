import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nativeSnapshot } from '../../../src/lib/background.ts'
import { employee, entry, makeState } from '../../helpers/state.ts'

const now = new Date(2026, 11, 10, 12, 0)

test('copies autoOutHrs, remindAt, employees, and the open shifts only', () => {
  const state = makeState({
    settings: { autoOutHrs: 12, remindAt: '21:30' },
    employees: [
      employee({ id: 'a', name: 'Rami', phone: '0599', rate: 30 }),
      employee({ id: 'b', name: 'Huda' }),
    ],
    entries: [
      entry({ id: '1', empId: 'a', date: '2026-12-10', start: '08:00' }),
      entry({ id: '2', empId: 'b', date: '2026-12-09', hours: 6, updatedAt: '2026-12-09T20:00:00.000Z' }),
      entry({ id: '3', empId: 'a', date: '2026-12-08', start: '22:00', end: '02:00' }),
      entry({ id: '4', empId: 'b', date: '2026-12-07', start: '09:00', keepOpen: true }),
    ],
  })
  const snap = nativeSnapshot(state, now)
  assert.equal(snap.updatedAt, now.toISOString())
  assert.equal(snap.autoOutHrs, 12)
  assert.equal(snap.remindAt, '21:30')
  // employees keep only id and name (phone and own rate stay in the notebook)
  assert.deepEqual(snap.employees, [
    { id: 'a', name: 'Rami' },
    { id: 'b', name: 'Huda' },
  ])
  // closed shifts and plain hours are none of the worker's business, and would grow for years
  assert.deepEqual(snap.entries, [
    { id: '1', empId: 'a', date: '2026-12-10', start: '08:00', keepOpen: undefined },
    { id: '4', empId: 'b', date: '2026-12-07', start: '09:00', keepOpen: true },
  ])
})

test('remindTitle and the widget wording are empty placeholders in the pure builder', () => {
  const snap = nativeSnapshot(makeState({ settings: { autoOutHrs: 3, remindAt: '07:00' } }), now)
  assert.deepEqual([snap.remindTitle, snap.subNone, snap.subMany, snap.subMore, snap.am, snap.pm], ['', '', '', '', '', ''])
  assert.equal(snap.autoOutHrs, 3)
  assert.equal(snap.remindAt, '07:00')
})

test('an empty notebook snapshots as empty lists with the settings off', () => {
  const snap = nativeSnapshot(makeState(), now)
  assert.deepEqual(snap.employees, [])
  assert.deepEqual(snap.entries, [])
  assert.equal(snap.autoOutHrs, 0)
  assert.equal(snap.remindAt, '')
})
