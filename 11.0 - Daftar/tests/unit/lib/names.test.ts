import { test } from 'node:test'
import assert from 'node:assert/strict'

const { sortByName, matchesSearch } = await import('../../../src/lib/names.ts')
const emp = (name: string, phone?: string) => ({ id: name, name, phone })

test('names sort by alphabet, the app language first', () => {
  const list = ['Zaid', 'سامي', 'amal', 'أحمد', 'Ali 10', 'Ali 2', 'ياسر'].map((n) => emp(n))
  assert.deepEqual(sortByName(list, 'en').map((e) => e.name), ['Ali 2', 'Ali 10', 'amal', 'Zaid', 'أحمد', 'سامي', 'ياسر'])
  assert.deepEqual(sortByName(list, 'ar').map((e) => e.name), ['أحمد', 'سامي', 'ياسر', 'Ali 2', 'Ali 10', 'amal', 'Zaid'])
})

test('search ignores hamza, short vowels, accents and digit script', () => {
  assert.ok(matchesSearch(emp('أحمد'), 'احمد'))
  assert.ok(matchesSearch(emp('مُحَمَّد'), 'محمد'))
  assert.ok(matchesSearch(emp('فاطمة'), 'فاطمه'))
  assert.ok(matchesSearch(emp('Ömer'), 'omer'))
  assert.ok(matchesSearch(emp('Sami', '0599 123 456'), '٠٥٩٩'))
  assert.ok(!matchesSearch(emp('Sami', '0599 123 456'), 'Rami'))
})
