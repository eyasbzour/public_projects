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

const { applyAutoClockOut, clockIn, clockOut, deleteEmployees, deleteEntry, getState, markPaid, numText, openEntry, parseNum, reopen, replaceState, saveEmployee, saveEntries, saveSettings } = await import('../../../src/lib/store.ts')
const { daysAgoIso, employee, entry, makeState, minutesAgo, payment } = await import('../../helpers/state.ts')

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
  replaceState({
    // an old shape: no bizName/bizPhone/autoOutHrs/remindAt/dayStart/lateGrace/clock/empSort/payBy keys
    settings: { dayHours: 7, rate: 25, currency: 'USD', lang: 'en' } as never,
    employees: [{ id: 'a', name: 'Rami' }],
    entries: [{ id: '1', empId: 'a', date: '2026-12-01', hours: 8 }],
  })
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

test('every action saves once, and its Undo puts the notebook back and leaves later changes alone', () => {
  const start = minutesAgo(90)
  const before = makeState({
    employees: [employee({ id: 'a', name: 'Rami' }), employee({ id: 'b', name: 'Huda' }), employee({ id: 'c', name: 'Sami' })],
    entries: [
      entry({ id: 'x', empId: 'a', date: '2026-01-05', hours: 8 }),
      entry({ id: 'y', empId: 'b', date: '2026-01-05', hours: 8 }),
      entry({ id: 'live', empId: 'c', date: start.date, start: start.hm }),
    ],
    paid: [payment({ empId: 'b', date: '2026-01-05', amount: 80 })],
  })
  let saves = 0
  const { setItem } = localStorage
  localStorage.setItem = (k, v) => { saves++; setItem(k, v) }
  const sorted = () => {
    const { settings, ...lists } = getState()
    return { settings, ...Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, [...v].sort((p, q) => JSON.stringify(p).localeCompare(JSON.stringify(q)))])) }
  }
  const actions: Record<string, () => () => void> = {
    pay: () => markPaid([{ empId: 'a', date: '2026-01-05', amount: 80 }, { empId: 'b', date: '2026-01-05', amount: 90 }]),
    unpay: () => markPaid([{ empId: 'b', date: '2026-01-05', amount: null }]),
    deletePeople: () => deleteEmployees(['a', 'b']),
    deleteEntry: () => deleteEntry('y'),
    clockIn: () => clockIn(['a', 'b']),
    clockOut: () => clockOut().undo,
    move: () => saveEntries([{ id: 'y', empId: 'b', date: '2026-01-06', hours: 8 }]),
    restore: () => replaceState(makeState({ settings: { lang: 'ar' } })),
  }
  for (const [name, act] of Object.entries(actions)) {
    replaceState(before)
    const was = sorted()
    saves = 0
    const undo = act()
    assert.equal(saves, 1, name)
    assert.notDeepEqual(sorted(), was, name)
    undo()
    assert.equal(saves, 2, name)
    assert.deepEqual(sorted(), was, name)
  }

  replaceState(before)
  const undo = markPaid([{ empId: 'a', date: '2026-01-05', amount: 80 }])
  clockIn(['b'])
  undo()
  assert.deepEqual([getState().paid.length, !!openEntry(getState().entries, 'b')], [1, true])
  localStorage.setItem = setItem
})

test('clocking out ends running shifts, drops a mis-tap, and leaves a shift forgotten for days to be asked about', () => {
  const [long, now] = [minutesAgo(30), minutesAgo(0)]
  replaceState(makeState({
    employees: [employee({ id: 'a' }), employee({ id: 'b' }), employee({ id: 'c' })],
    entries: [
      entry({ id: 'run', empId: 'a', date: long.date, start: long.hm }),
      entry({ id: 'tap', empId: 'b', date: now.date, start: now.hm }),
      entry({ id: 'old', empId: 'c', date: daysAgoIso(3), start: '08:00' }),
    ],
  }))
  const { closed, dropped } = clockOut(undefined, () => now.at)
  assert.deepEqual([closed.map((e) => e.id), dropped.map((e) => e.id)], [['run'], ['tap']])
  assert.equal(openEntry(getState().entries, 'c')?.id, 'old')
})

test('a shift put back on the clock past the auto-close limit stays there, also after an edit', () => {
  const start = minutesAgo(5 * 60)
  replaceState(makeState({ settings: { autoOutHrs: 3 }, employees: [employee({ id: 'a' })], entries: [entry({ id: 'x', empId: 'a', date: start.date, start: start.hm })] }))
  const { closed, undo } = applyAutoClockOut()
  assert.equal(closed.length, 1)
  undo()
  assert.equal(applyAutoClockOut().closed.length, 0)
  const open = getState().entries[0]
  saveEntries([{ id: 'x', empId: 'a', date: open.date, start: open.start }])
  assert.equal(applyAutoClockOut().closed.length, 0)
  // Resume does the same for a shift someone clocked out
  reopen(clockOut(['x']).closed)
  assert.equal(applyAutoClockOut().closed.length, 0)
})

test('a change of pay is remembered once a day, and only when days before today need the old one', () => {
  const yesterday = daysAgoIso(1), today = daysAgoIso(0)
  const people = [employee({ id: 'a', name: 'Rami' })]
  replaceState(makeState({ settings: { rate: 10 }, employees: people, entries: [entry({ empId: 'a', date: yesterday, hours: 8 })] }))
  saveSettings({ rate: 1 }) // as it is typed
  saveSettings({ rate: 15 })
  assert.deepEqual(getState().settings.earlier?.map((x) => [x.before, x.rate]), [[today, 10]])
  saveSettings({ rate: 10 })
  saveSettings({ theme: 'dark' })
  assert.equal(getState().settings.earlier, undefined)

  saveEmployee({ id: 'a', name: 'Rami', rate: 12 })
  assert.deepEqual(getState().employees[0].earlier?.map((x) => [x.before, x.rate]), [[today, undefined]])
  saveEmployee({ id: 'a', name: 'Rami Saleh', rate: 12 })
  assert.equal(getState().employees[0].earlier?.length, 1)

  replaceState(makeState({ settings: { rate: 10 }, employees: people, entries: [entry({ empId: 'a', date: today, hours: 8 })] }))
  saveSettings({ rate: 15 })
  assert.equal(getState().settings.earlier, undefined)
})
