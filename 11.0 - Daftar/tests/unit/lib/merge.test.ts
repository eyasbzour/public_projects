import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeStates } from '../../../src/lib/merge.ts'
import type { State } from '../../../src/lib/types.ts'
import { baseSettings } from '../../helpers/state.ts'

const settings = baseSettings({ rate: 20 })
const at = (d: string) => `${d}T12:00:00.000Z`
let n = 0
const fresh = () => `new-${++n}` as ReturnType<typeof crypto.randomUUID>

const phone: State = {
  settings,
  employees: [{ id: 'r', name: 'Rami', phone: '0599' }, { id: 'h1', name: 'Huda' }],
  entries: [
    { id: 'e1', empId: 'r', date: '2026-12-01', hours: 8 },
    { id: 'e2', empId: 'r', date: '2026-12-02', start: '08:00', end: '16:00' },
    { id: 'e3', empId: 'h1', date: '2026-12-01', hours: 5 },
  ],
  paid: [{ empId: 'r', date: '2026-12-01', at: at('2026-12-03'), amount: 160 }],
  deleted: [],
}

test('a backup identical to the phone adds nothing and asks nothing', () => {
  const r = mergeStates(phone, structuredClone(phone))
  assert.deepEqual(r.conflicts, [])
  assert.deepEqual(r.added, { people: 0, days: 0, paid: 0 })
  assert.deepEqual(r.state, phone)
})

test('new people, their days and paid marks are added; this phone keeps its settings', () => {
  const backup: State = {
    settings: { ...settings, lang: 'ar' },
    employees: [...phone.employees, { id: 's', name: 'Sami' }],
    entries: [...phone.entries, { id: 'e9', empId: 's', date: '2026-12-05', hours: 4 }, { id: 'e10', empId: 'r', date: '2026-12-06', hours: 2 }],
    paid: [...phone.paid, { empId: 's', date: '2026-12-05', at: at('2026-12-06'), amount: 80 }],
    deleted: [],
  }
  const r = mergeStates(phone, backup)
  assert.deepEqual(r.conflicts, [])
  assert.deepEqual(r.added, { people: 1, days: 2, paid: 1 })
  assert.equal(r.state.settings.lang, 'en')
  assert.ok(r.state.entries.some((e) => e.id === 'e9') && r.state.entries.some((e) => e.id === 'e10'))
})

test('one person with different details asks; the backup side replaces them, keeping the id', () => {
  const backup: State = { ...phone, employees: [{ id: 'r', name: 'Rami', phone: '0598', rate: 30 }, phone.employees[1]] }
  const r = mergeStates(phone, backup)
  assert.deepEqual(r.conflicts.map((c) => c.id), ['person:r'])
  assert.equal(r.state.employees[0].phone, '0599') // default: this phone
  const t = mergeStates(phone, backup, { 'person:r': 'theirs' })
  assert.deepEqual(t.state.employees[0], { id: 'r', name: 'Rami', phone: '0598', rate: 30 })
})

test('the same name added on each phone asks: same person merges their days, two people stay apart', () => {
  const backup: State = {
    settings,
    employees: [{ id: 'h2', name: ' huda ' }],
    entries: [{ id: 'x1', empId: 'h2', date: '2026-12-01', hours: 6 }, { id: 'x2', empId: 'h2', date: '2026-12-04', hours: 3 }],
    paid: [],
    deleted: [],
  }
  const same = mergeStates(phone, backup)
  assert.deepEqual(same.conflicts.map((c) => c.id), ['match:h2', 'person:h1', 'day:h1 2026-12-01'])
  assert.equal(same.added.people, 0)
  assert.ok(same.state.entries.some((e) => e.id === 'x2' && e.empId === 'h1')) // their new day joins Huda here
  const apart = mergeStates(phone, backup, { 'match:h2': 'separate' })
  assert.deepEqual(apart.conflicts.map((c) => c.id), ['match:h2']) // nothing in common left to ask
  assert.equal(apart.added.people, 1)
  assert.equal(apart.state.employees.length, 3)
})

test('a day logged differently asks; the chosen side brings its paid state with it', () => {
  const backup: State = {
    ...structuredClone(phone),
    entries: [
      { id: 'e1', empId: 'r', date: '2026-12-01', hours: 9 }, // edited after this phone marked it paid
      phone.entries[1], phone.entries[2],
    ],
    paid: [],
  }
  const r = mergeStates(phone, backup)
  assert.deepEqual(r.conflicts.map((c) => c.id), ['day:r 2026-12-01'])
  assert.equal(r.state.entries.find((e) => e.id === 'e1')?.hours, 8) // default: this phone
  assert.equal(r.state.paid.length, 1)
  const t = mergeStates(phone, backup, { 'day:r 2026-12-01': 'theirs' })
  assert.equal(t.state.entries.filter((e) => e.empId === 'r' && e.date === '2026-12-01').map((e) => e.hours).join(), '9')
  assert.equal(t.state.paid.length, 0) // the backup's version of the day was not paid
})

test('paid on either phone stays paid; where both marked a day, the later mark wins', () => {
  const backup: State = {
    ...structuredClone(phone),
    paid: [
      { empId: 'r', date: '2026-12-01', at: at('2026-12-09'), amount: 160 },
      { empId: 'r', date: '2026-12-02', at: at('2026-12-09'), amount: 160 },
      { empId: 'r', date: '2026-12-07', at: at('2026-12-09'), amount: 50 }, // a day with no time: dropped
    ],
  }
  const r = mergeStates(phone, backup)
  assert.deepEqual(r.state.paid.map((p) => `${p.date} ${p.at}`).sort(), [`2026-12-01 ${at('2026-12-09')}`, `2026-12-02 ${at('2026-12-09')}`])
  assert.equal(r.added.paid, 1)
})

test('an entry whose id is already used here, on another day, gets a new id instead of clashing', () => {
  const backup: State = { ...structuredClone(phone), entries: [...phone.entries.slice(1), { id: 'e1', empId: 'r', date: '2026-12-08', hours: 8 }] }
  const r = mergeStates(phone, backup, {}, fresh)
  const ids = r.state.entries.map((e) => e.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(r.state.entries.some((e) => e.date === '2026-12-08' && e.id.startsWith('new-')))
})

test('what one phone deleted is deleted on the other, and not brought back', () => {
  // the backup deleted Huda and Rami's Dec 2 entry; this phone had not touched them since
  const backup: State = {
    ...structuredClone(phone),
    employees: [phone.employees[0]],
    entries: [phone.entries[0]],
    deleted: [{ kind: 'employee', id: 'h1', at: at('2026-12-05') }, { kind: 'entry', id: 'e2', at: at('2026-12-05') }],
  }
  const r = mergeStates(phone, backup)
  assert.deepEqual(r.conflicts, [])
  assert.deepEqual(r.state.employees.map((e) => e.id), ['r'])
  assert.deepEqual(r.state.entries.map((e) => e.id), ['e1'])
  assert.deepEqual(r.state.deleted.map((d) => d.id).sort(), ['e2', 'h1'])
  // and the other way: this phone deleted them, the backup still has them
  const back = mergeStates(r.state, phone)
  assert.deepEqual(back.conflicts, [])
  assert.deepEqual(back.state.entries.map((e) => e.id), ['e1'])
  assert.deepEqual(back.added, { people: 0, days: 0, paid: 0 })
})

test('something changed after the other phone deleted it asks; keeping it is the default', () => {
  const mine = structuredClone(phone)
  mine.entries[1] = { ...mine.entries[1], end: '17:00', updatedAt: at('2026-12-08') }
  mine.employees[1] = { ...mine.employees[1], updatedAt: at('2026-12-08') }
  const backup: State = {
    ...structuredClone(phone),
    employees: [phone.employees[0]],
    entries: [phone.entries[0]],
    deleted: [{ kind: 'employee', id: 'h1', at: at('2026-12-05') }, { kind: 'entry', id: 'e2', at: at('2026-12-05') }],
  }
  const r = mergeStates(mine, backup)
  assert.deepEqual(r.conflicts.map((c) => c.id), ['deleted:mine:h1', 'deleted:mine:e2'])
  assert.ok(r.conflicts.every((c) => c.kind === 'deleted' && c.by === 'theirs'))
  assert.equal(r.state.entries.length, 3)
  assert.deepEqual(r.state.deleted, []) // kept, so the notes go
  const gone = mergeStates(mine, backup, { 'deleted:mine:h1': 'remove', 'deleted:mine:e2': 'remove' })
  assert.deepEqual(gone.state.entries.map((e) => e.id), ['e1'])
  assert.equal(gone.state.deleted.length, 2)
})

test('a paid mark and its removal: the later of the two wins, without asking', () => {
  // the backup unpaid Dec 1 after this phone marked it; this phone paid Dec 2 after the backup unpaid it
  const mine = { ...structuredClone(phone), paid: [...phone.paid, { empId: 'r', date: '2026-12-02', at: at('2026-12-09'), amount: 160 }] }
  const backup: State = {
    ...structuredClone(phone),
    paid: [],
    deleted: [{ kind: 'paid', id: 'r 2026-12-01', at: at('2026-12-04') }, { kind: 'paid', id: 'r 2026-12-02', at: at('2026-12-04') }],
  }
  const r = mergeStates(mine, backup)
  assert.deepEqual(r.conflicts, [])
  assert.deepEqual(r.state.paid.map((p) => p.date), ['2026-12-02'])
  assert.deepEqual(r.state.deleted.map((d) => d.id), ['r 2026-12-01'])
})

test('where both changed something, the side changed last is suggested', () => {
  const mine = structuredClone(phone)
  mine.employees[0] = { ...mine.employees[0], updatedAt: at('2026-12-02') }
  mine.entries[0] = { ...mine.entries[0], updatedAt: at('2026-12-09') }
  const backup = structuredClone(phone)
  backup.employees[0] = { ...backup.employees[0], phone: '0598', updatedAt: at('2026-12-06') }
  backup.entries[0] = { ...backup.entries[0], hours: 9, updatedAt: at('2026-12-06') }
  const r = mergeStates(mine, backup)
  assert.deepEqual(r.conflicts.map((c) => [c.id, c.kind !== 'match' && c.kind !== 'deleted' ? c.newer : '']), [['person:r', 'theirs'], ['day:r 2026-12-01', 'mine']])
  assert.equal(r.state.employees[0].phone, '0598')
  assert.equal(r.state.entries.find((e) => e.id === 'e1')?.hours, 8)
})
