import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backupJson, readBackup, autoBackupName, parseAutoBackupName } from '../../../src/lib/backup.ts'

const state = {
  settings: { dayHours: 8, rate: 20, otMult: 1.5, currency: 'ILS', lang: 'ar', theme: 'system', weekStart: 6 },
  employees: [{ id: 'a', name: 'رامي', phone: '0599 123 456', rate: 30, earlier: [{ before: '2026-12-05', rate: 25 }] }, { id: 'b', name: 'Huda' }],
  entries: [
    { id: '1', empId: 'a', date: '2026-12-01', start: '08:00', end: '16:30' },
    { id: '2', empId: 'b', date: '2026-12-01', hours: 6 },
    { id: '3', empId: 'a', date: '2026-12-10', start: '08:00' },
  ],
  paid: [{ empId: 'a', date: '2026-12-01', at: '2026-12-02T10:00:00.000Z', amount: 255 }],
  deleted: [{ kind: 'entry', id: 'gone', at: '2026-12-03T10:00:00.000Z' }],
} as const

test('a backup reads back exactly as it was saved', () => {
  const json = backupJson(structuredClone(state) as never, '1.1.8', new Date('2026-12-10T12:00:00Z'))
  const r = readBackup(json)
  assert.ok(r.ok)
  assert.deepEqual(r.data, state)
  assert.equal(r.savedAt, '2026-12-10T12:00:00.000Z')
  assert.deepEqual([r.employees, r.entries], [2, 3])
})

test('a backup without paid marks (saved before 1.1.5) still reads', () => {
  const { paid: _, deleted: __, ...old } = state
  const r = readBackup(JSON.stringify({ app: 'daftar', format: 1, savedAt: '', version: '1.1.0', data: old }))
  assert.ok(r.ok)
  assert.deepEqual(r.data.paid, [])
  assert.deepEqual(r.data.deleted, [])
})

test('files that are not backups, from a newer app, or damaged are refused', () => {
  const wrap = (data: unknown, format = 1) => JSON.stringify({ app: 'daftar', format, savedAt: '', version: '9', data })
  const err = (text: string) => { const r = readBackup(text); return r.ok ? 'ok' : r.error }
  assert.equal(err('not json at all'), 'notBackup')
  assert.equal(err(JSON.stringify({ hello: 1 })), 'notBackup')
  assert.equal(err(wrap(state, 2)), 'newer')
  assert.equal(err(wrap({ ...state, employees: 'x' })), 'damaged')
  assert.equal(err(wrap({ ...state, employees: [{ id: 'a', name: 'Rami', earlier: [{ rate: 25 }] }] })), 'damaged') // until when?
  assert.equal(err(wrap({ ...state, settings: null })), 'damaged')
  assert.equal(err(wrap({ ...state, settings: { ...state.settings, lang: 'he' } })), 'damaged')
  assert.equal(err(wrap({ ...state, settings: { ...state.settings, earlier: [{ before: '2026-12-05', rate: '10' }] } })), 'damaged')
  assert.equal(err(wrap({ ...state, entries: [{ id: '9', empId: 'a', date: '1 Dec' , hours: 2 }] })), 'damaged')
  assert.equal(err(wrap({ ...state, entries: [{ id: '9', empId: 'a', date: '2026-12-01' }] })), 'damaged') // no time at all
  assert.equal(err(wrap({ ...state, paid: [{ empId: 'a', date: '2026-12-01' }] })), 'damaged')
  assert.equal(err(wrap({ ...state, deleted: [{ kind: 'shift', id: 'x', at: '' }] })), 'damaged')
})

test('automatic backup names carry their moment and sort newest last', () => {
  const at = new Date(2026, 11, 10, 21, 5, 9)
  assert.equal(autoBackupName(at), 'daftar-auto-20261210-210509.json')
  assert.equal(parseAutoBackupName(autoBackupName(at)), at.getTime())
  assert.equal(parseAutoBackupName('daftar-backup-2026-12-10.json'), null)
  assert.equal(parseAutoBackupName('daftar-auto-yesterday.json'), null)
  assert.equal(parseAutoBackupName('notes.txt'), null)
  assert.equal(parseAutoBackupName('daftar-auto-20269999-999999.json'), null) // out-of-range fields do not roll over
  assert.equal(parseAutoBackupName('daftar-auto-20260230-120000.json'), null)
})
