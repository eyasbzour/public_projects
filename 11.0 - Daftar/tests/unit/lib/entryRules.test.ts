import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkEntry, type Draft } from '../../../src/lib/entryRules.ts'
import { entry } from '../../helpers/state.ts'

const now = new Date(2026, 11, 10, 12, 0) // 10 Dec 2026, 12:00
const today = '2026-12-10', before = '2026-12-09'
const draft = (d: Partial<Draft> = {}): Draft => ({ empIds: ['a'], dates: [before], start: '08:00', end: '16:00', ...d })

test('a draft becomes one entry for each person on each day', () => {
  assert.deepEqual(checkEntry(draft({ empIds: ['a', 'b'], dates: ['2026-12-08', before], hours: 7.5 }), [], undefined, now), [
    { empId: 'a', date: '2026-12-08', hours: 7.5 }, { empId: 'b', date: '2026-12-08', hours: 7.5 },
    { empId: 'a', date: before, hours: 7.5 }, { empId: 'b', date: before, hours: 7.5 },
  ])
  assert.deepEqual(checkEntry(draft({ dates: [today], end: '' }), [], undefined, now), [{ empId: 'a', date: today, start: '08:00', end: undefined }])
})

test('each rule says what is wrong and where', () => {
  const logged = entry({ id: 'x', empId: 'a', date: before, start: '08:00', end: '12:00' })
  const running = entry({ id: 'r', empId: 'a', date: before, start: '22:00' })
  const cases: [Partial<Draft>, typeof logged[], string, string][] = [
    [{ empIds: [] }, [], 'who', 'pick.noPeople'],
    [{ dates: [] }, [], 'who', 'pick.noDays'],
    [{ dates: [before, '2026-12-11'] }, [], 'start', 'day.future'],
    [{ empIds: ['b', 'a'] }, [logged], 'start', 'entry.duplicate'],
    [{ hours: NaN }, [], 'start', 'entry.invalid'],
    [{ hours: 25 }, [], 'start', 'entry.invalid'],
    [{ start: '' }, [], 'start', 'entry.invalid'],
    [{ end: '08:00' }, [], 'end', 'entry.sameTime'],
    [{ end: '' }, [], 'end', 'entry.endRequired'],
    [{ dates: [before, today], end: '' }, [], 'end', 'entry.endRequired'],
    [{ dates: [today], start: '12:01', end: '' }, [], 'start', 'entry.notYet'],
    [{ dates: [today], end: '' }, [running], 'end', 'entry.alreadyOpen'],
    [{ empIds: ['a', 'b'], dates: [today], end: '' }, [running], 'end', 'entry.alreadyOpenSome'],
  ]
  for (const [d, entries, at, text] of cases) assert.deepEqual(checkEntry(draft(d), entries, undefined, now), { at, text }, text)
})

test('an edited entry may share its day with the same person, but not move onto someone else', () => {
  const mine = entry({ id: '1', empId: 'a', date: before, start: '08:00', end: '12:00' })
  const second = entry({ id: '2', empId: 'a', date: before, start: '13:00', end: '17:00' })
  const theirs = entry({ id: '3', empId: 'b', date: before, hours: 8 })
  assert.ok(Array.isArray(checkEntry(draft(), [mine, second, theirs], mine, now)))
  assert.deepEqual(checkEntry(draft({ empIds: ['b'] }), [mine, second, theirs], mine, now), { at: 'start', text: 'entry.duplicate' })
})
