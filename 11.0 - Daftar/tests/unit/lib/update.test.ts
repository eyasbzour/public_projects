import { test } from 'node:test'
import assert from 'node:assert/strict'
import pkg from '../../../package.json' with { type: 'json' }

// src/lib/update.ts reads the Vite-defined globals __APP_VERSION__ / __UPDATE_REPO__ at module
// load (see vite.config.ts `define`), so they must exist before the module is imported. Derive
// them from package.json the same way vite.config.ts does, so a version bump can't rot this test.
const repo = pkg.repository.replace(/^github:/, '')
const g = globalThis as unknown as Record<string, string>
g.__APP_VERSION__ = pkg.version
g.__UPDATE_REPO__ = repo

// src/lib/update.ts reads localStorage per call (dismissal persistence), so install a minimal
// Map-backed stub before importing it. `storage` is the backing store the dismissal test asserts on.
const storage = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (key: string) => storage.get(String(key)) ?? null,
  setItem: (key: string, value: string) => { storage.set(String(key), String(value)) },
  removeItem: (key: string) => { storage.delete(String(key)) },
  clear: () => { storage.clear() },
  key: (index: number) => [...storage.keys()][index] ?? null,
  get length() { return storage.size },
}

const { APP_VERSION, UPDATE_DISMISSED_KEY, DEVELOPER_HANDLE, isNewer, isDismissed, dismissUpdate } = await import('../../../src/lib/update.ts')

test('isNewer compares numeric segments, not strings (1.10.0 > 1.9.3)', () => {
  assert.equal(APP_VERSION, pkg.version)
  assert.equal(DEVELOPER_HANDLE, repo.split('/')[0])
  assert.equal(isNewer('1.10.0', '1.9.3'), true)
  assert.equal(isNewer('2.0.0', '1.99.99'), true)
})

test('isNewer: equal versions are not newer, and missing segments count as 0', () => {
  assert.equal(isNewer(pkg.version, pkg.version), false)
  assert.equal(isNewer('1.1', '1.1.0'), false)
  assert.equal(isNewer('1.1.1', '1.1'), true)
  assert.equal(isNewer('1.0.0', '1'), false)
})

test('isNewer: older versions are not newer', () => {
  assert.equal(isNewer(pkg.version, '999.0.0'), false)
  assert.equal(isNewer('0.9.9', pkg.version), false)
  assert.equal(isNewer('1.1.9', '1.10.0'), false)
})

// Dismissal is persisted in localStorage under UPDATE_DISMISSED_KEY and read per call (no
// module-level cache), so asserting the stub's backing store after dismissUpdate proves the
// dismissal would survive a restart.
test('dismissUpdate persists the dismissed version in localStorage', () => {
  assert.equal(isDismissed('9.9.9'), false)
  dismissUpdate('9.9.9')
  assert.equal(storage.get(UPDATE_DISMISSED_KEY), '9.9.9')
  assert.equal(isDismissed('9.9.9'), true)
  assert.equal(isDismissed('9.9.10'), false)
})

test('dismissal still holds in-session when the storage write fails (private mode)', () => {
  const ls = (globalThis as { localStorage: Storage }).localStorage
  const realSetItem = ls.setItem.bind(ls)
  ls.setItem = () => { throw new Error('QuotaExceeded') }
  try {
    dismissUpdate('8.8.8')
    assert.equal(storage.has(UPDATE_DISMISSED_KEY), true) // still holds the earlier 9.9.9
    assert.equal(isDismissed('8.8.8'), true) // in-memory mirror carries this session
  } finally {
    ls.setItem = realSetItem
  }
})
