/* Finding and ordering people by name, in Arabic, English or both. */
import type { Employee } from './types'

/** Arabic-Indic and Persian digits as 0-9, so ٠٥٩٩ finds 0599. */
export const asciiDigits = (s: string) => s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) & 0xf))

/**
 * How a name is compared in search: case, accents (Ömer = omer), Arabic short vowels and tatweel
 * ignored, and the letters people type interchangeably made one: أ إ آ ٱ = ا, ة = ه, ى = ي.
 */
export const searchKey = (s: string) =>
  s.normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A')

export function matchesSearch(emp: Employee, query: string) {
  const needle = searchKey(query.trim())
  if (!needle) return true
  const digits = asciiDigits(needle).replace(/\D/g, '')
  return searchKey(emp.name).includes(needle) || (!!digits && !!emp.phone && asciiDigits(emp.phone).replace(/\D/g, '').includes(digits))
}

/**
 * A-Z by name. Arabic and Latin names each keep their own alphabet, and the app's language goes
 * first: in Arabic, ا to ي then A to Z; in English, A to Z then ا to ي. Numbers count up (Ali 2
 * before Ali 10), and case and accents don't split names apart.
 */
export const sortByName = (list: Employee[], locale: string) => {
  const { compare } = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  return [...list].sort((a, b) => compare(a.name.trim(), b.name.trim()) || compare(a.name, b.name))
}
