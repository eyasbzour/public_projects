import { isoDate, nowHM } from './dates.ts'
import type { Key } from './i18n'
import { isOpen } from './pay.ts'
import type { Entry } from './types'

/** What the entry form holds: one time for these people on these days. With `hours` set it is a plain figure (NaN when unreadable) and the times are ignored. */
export type Draft = { empIds: string[]; dates: string[]; start: string; end: string; hours?: number }
/** What is wrong, as its message, and where the form says it: at who or which days, at the start (or the hours), or at the end. */
export type Problem = { at: 'who' | 'start' | 'end'; text: Key }

/** A start with no end is a shift running now, so on today alone it can't be later than now. */
export const notYet = (dates: string[], start: string, now = new Date()) =>
  dates.length === 1 && dates[0] === isoDate(now) && start > nowHM(now)

/**
 * The entries a draft stands for, ready to save, or the first thing wrong with it. `editing` is the
 * entry being changed, if any. A person gets one new entry a day, none on a day still to come, and
 * one left open only today and only when they have no other shift open.
 */
export function checkEntry(draft: Draft, entries: Entry[], editing?: Entry, now = new Date()): Problem | Omit<Entry, 'id' | 'keepOpen' | 'updatedAt'>[] {
  const { empIds, dates, start, end, hours } = draft
  const today = isoDate(now)
  if (!empIds.length) return { at: 'who', text: 'pick.noPeople' }
  if (!dates.length) return { at: 'who', text: 'pick.noDays' }
  if (dates.some((d) => d > today)) return { at: 'start', text: 'day.future' }
  const others = entries.filter((e) => e.id !== editing?.id)
  // a day can hold two shifts (clocked in twice), so an entry may stay with its own person
  if (others.some((e) => e.empId !== editing?.empId && empIds.includes(e.empId) && dates.includes(e.date))) return { at: 'start', text: 'entry.duplicate' }
  if (hours !== undefined) {
    if (!(hours > 0 && hours <= 24)) return { at: 'start', text: 'entry.invalid' }
  } else {
    if (!start) return { at: 'start', text: 'entry.invalid' }
    if (end === start) return { at: 'end', text: 'entry.sameTime' }
    if (!end) {
      if (dates.length > 1 || dates[0] !== today) return { at: 'end', text: 'entry.endRequired' }
      if (notYet(dates, start, now)) return { at: 'start', text: 'entry.notYet' }
      if (others.some((e) => isOpen(e) && empIds.includes(e.empId))) return { at: 'end', text: empIds.length > 1 ? 'entry.alreadyOpenSome' : 'entry.alreadyOpen' }
    }
  }
  const time = hours !== undefined ? { hours } : { start, end: end || undefined }
  return dates.flatMap((date) => empIds.map((empId) => ({ empId, date, ...time })))
}
