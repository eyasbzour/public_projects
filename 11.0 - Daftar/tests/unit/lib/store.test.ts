import { test } from 'node:test'
import assert from 'node:assert/strict'

// src/lib/store.ts reads localStorage at load, so give it a trivial in-memory stub first.
// It also reads navigator.language for the default lang, so pin that too (don't rely on Node's).
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US' }, configurable: true })
const memory = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, String(v)),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
}

const { numText, parseNum, replaceState, getState } = await import('../../../src/lib/store.ts')

test('parseNum: empty and whitespace-only are NaN', () => {
  assert.ok(Number.isNaN(parseNum('')))
  assert.ok(Number.isNaN(parseNum('   ')))
})

test('parseNum: plain, padded and decimal numbers', () => {
  assert.equal(parseNum('42'), 42)
  assert.equal(parseNum('  42  '), 42)
  assert.equal(parseNum('1.5'), 1.5)
  assert.equal(parseNum('.5'), 0.5)
  assert.equal(parseNum('5.'), 5)
  assert.equal(parseNum('0'), 0)
  assert.equal(parseNum('-3'), -3)
})

test('parseNum: a comma separates thousands and nothing else', () => {
  assert.equal(parseNum('1,000'), 1000)
  assert.equal(parseNum('1,234,567.5'), 1234567.5)
  assert.equal(parseNum('١،٢٥٠'), 1250)
  for (const s of ['7,5', '1,2,3', '1,00', '1.000,5', ',500']) assert.ok(Number.isNaN(parseNum(s)), s)
  assert.equal(numText(1250.5), '1,250.5')
  assert.equal(parseNum(numText(1234567.25)), 1234567.25)
})

test('parseNum: strict, junk is NaN', () => {
  assert.ok(Number.isNaN(parseNum('abc')))
  assert.ok(Number.isNaN(parseNum('12abc')))
})

test('parseNum: Arabic and Persian digits, with their decimal and thousands marks', () => {
  assert.equal(parseNum('١٢٣'), 123)
  assert.equal(parseNum('۴۵۶'), 456)
  assert.equal(parseNum('٧٫٥'), 7.5)
  assert.equal(parseNum('١٬٢٥٠٫٥'), 1250.5)
})

test('parseNum: exponent notation goes through Number', () => {
  assert.equal(parseNum('1e3'), 1000)
})

// `complete` (the old-shape migration) is not exported, but replaceState runs through it:
// a partial, older-shaped notebook gets the newer settings keys filled in.
test('replaceState fills defaults for settings an older save lacks', () => {
  const before = replaceState({
    // an old shape: no bizName/bizPhone/autoOutHrs/remindAt/dayStart/lateGrace/clock/empSort/payBy keys
    settings: { dayHours: 7, rate: 25, currency: 'USD', lang: 'en' } as never,
    employees: [{ id: 'a', name: 'Rami' }],
    entries: [{ id: '1', empId: 'a', date: '2026-12-01', hours: 8 }],
  })
  assert.equal(before.employees.length, 0) // what was there, returned for Undo
  const s = getState()
  assert.equal(s.settings.dayHours, 7)
  assert.equal(s.settings.rate, 25)
  assert.equal(s.settings.currency, 'USD')
  assert.equal(s.settings.bizName, '')
  assert.equal(s.settings.bizPhone, '')
  assert.equal(s.settings.autoOutHrs, 0)
  assert.equal(s.settings.remindAt, '')
  assert.equal(s.settings.dayStart, '')
  assert.equal(s.settings.lateGrace, 5)
  assert.equal(s.settings.clock, 12)
  assert.equal(s.settings.payBy, 'hour')
  assert.equal(s.settings.empSort, 'name')
  assert.deepEqual(s.employees, [{ id: 'a', name: 'Rami' }])
  assert.equal(s.entries.length, 1)
  assert.deepEqual(s.paid, [])
  assert.deepEqual(s.deleted, [])
})
