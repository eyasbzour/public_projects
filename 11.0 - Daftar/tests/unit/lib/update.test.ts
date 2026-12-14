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

const { APP_VERSION, DEVELOPER_HANDLE, isNewer } = await import('../../../src/lib/update.ts')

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
