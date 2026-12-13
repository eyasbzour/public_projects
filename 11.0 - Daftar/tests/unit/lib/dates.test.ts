import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isoDate, parseDate, addHours, nowHM } from '../../../src/lib/dates.ts'

test('isoDate pads month and day, and round-trips through parseDate', () => {
  assert.equal(isoDate(new Date(2026, 0, 5)), '2026-01-05')
  assert.equal(isoDate(new Date(2026, 11, 31)), '2026-12-31')
  assert.equal(isoDate(parseDate('2026-02-28')), '2026-02-28')
})

test('leap day: 2024-02-29 parses, and a non-leap Feb 29 rolls over to Mar 1 (Date semantics)', () => {
  const leap = parseDate('2024-02-29')
  assert.deepEqual([leap.getFullYear(), leap.getMonth(), leap.getDate()], [2024, 1, 29])
  assert.equal(isoDate(leap), '2024-02-29')
  // parseDate is a thin wrapper over `new Date(y, m - 1, d)`, so overflow rolls instead of failing
  assert.equal(isoDate(parseDate('2023-02-29')), '2023-03-01')
  assert.equal(isoDate(parseDate('2026-13-01')), '2027-01-01')
  assert.equal(isoDate(parseDate('2026-01-32')), '2026-02-01')
})

test('parseDate gives local midnight, and garbage gives an Invalid Date', () => {
  const d = parseDate('2026-12-01')
  assert.deepEqual([d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()], [0, 0, 0, 0])
  assert.ok(Number.isNaN(parseDate('not-a-date').getTime()))
  assert.ok(Number.isNaN(parseDate('').getTime()))
  assert.ok(Number.isNaN(parseDate('2026-12-01T10:00').getTime()))
})

test('nowHM zero-pads and drops seconds', () => {
  assert.equal(nowHM(new Date(2026, 11, 10, 0, 0, 45)), '00:00')
  assert.equal(nowHM(new Date(2026, 11, 10, 9, 5, 59)), '09:05')
  assert.equal(nowHM(new Date(2026, 11, 10, 23, 59)), '23:59')
})

test('addHours wraps past midnight and before it, and rounds fractional hours to minutes', () => {
  assert.equal(addHours('22:00', 8), '06:00')
  assert.equal(addHours('23:30', 1), '00:30')
  assert.equal(addHours('00:00', -1), '23:00')
  assert.equal(addHours('08:15', 0.25), '08:30')
  assert.equal(addHours('08:00', 24), '08:00')
  assert.equal(addHours('08:00', 25.5), '09:30')
  assert.equal(addHours('12:00', 0), '12:00')
})
