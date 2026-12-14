import { test } from 'node:test'
import assert from 'node:assert/strict'
import { onDevice } from '../../../src/lib/onDevice.ts'

const saved = new Map<string, string>()
let full = false
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => { if (full) throw new Error('SecurityError'); return saved.get(k) ?? null },
  setItem: (k: string, v: string) => { if (full) throw new Error('QuotaExceededError'); saved.set(k, v) },
}

test('a choice survives a restart, and holds for the session when it cannot be saved', () => {
  const load = () => onDevice('k', (s) => s ?? (s === null ? 'nothing saved' : 'unreadable'))
  const first = load()
  assert.equal(first.get(), 'nothing saved')
  first.set('a')
  assert.equal(load().get(), 'a')

  full = true
  first.set('b')
  assert.equal(first.get(), 'b')
  assert.equal(load().get(), 'unreadable')
  full = false
  assert.equal(load().get(), 'a')
})
