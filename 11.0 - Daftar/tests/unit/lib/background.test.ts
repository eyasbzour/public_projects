import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nativeSnapshot } from '../../../src/lib/background.ts'
import { employee, entry, makeState } from '../../helpers/state.ts'
import fixture from '../../fixtures/native-state.json' with { type: 'json' }

/** The snapshot as it crosses to the Android side. */
const crossed = (state: ReturnType<typeof makeState>) => JSON.parse(JSON.stringify(nativeSnapshot(state))) as unknown

// CapWorkerParseTest.java reads the same file, so the two sides cannot drift apart unseen
test('hands over the settings, the wording, names and the open shifts only', () => {
  const state = makeState({
    settings: { autoOutHrs: 12, remindAt: '21:30' },
    // phone and own rate stay in the notebook
    employees: [employee({ id: 'a', name: 'Rami', phone: '0599', rate: 30 }), employee({ id: 'b', name: 'Huda' })],
    entries: [
      entry({ id: '1', empId: 'a', date: '2026-12-10', start: '08:00' }),
      // closed shifts and plain hours would grow for years
      entry({ id: '2', empId: 'b', date: '2026-12-09', hours: 6, updatedAt: '2026-12-09T20:00:00.000Z' }),
      entry({ id: '3', empId: 'a', date: '2026-12-08', start: '22:00', end: '02:00' }),
      entry({ id: '4', empId: 'b', date: '2026-12-09', start: '20:30', keepOpen: true }),
    ],
  })
  assert.deepEqual(crossed(state), fixture)
})

test('the wording follows the language and the clock', () => {
  assert.deepEqual(nativeSnapshot(makeState({ settings: { lang: 'ar' } })).words,
    { subNone: 'لا أحد في الدوام', subMany: '{n} في الدوام', out: 'خروج', undo: 'تراجع', failed: 'تعذّر الحفظ. افتح دفتر وسجّل من هناك.', am: 'ص', pm: 'م' })
  const { am, pm } = nativeSnapshot(makeState({ settings: { clock: 24 } })).words
  assert.deepEqual([am, pm], ['', ''])
})
