import { useSyncExternalStore } from 'react'
import { getState, openEntry, useStore } from './store'
import type { Employee, Entry } from './types'

/**
 * The first-run guide: set the pay, add someone, clock them in, see the pay add up, and where the
 * calendar adds a forgotten shift ('days' is its last word, once a day was opened). It points at
 * the app's own buttons and moves on as they are used (components/Guide.tsx). Settings replays it.
 */
export type GuideStep = 'setup' | 'add' | 'clock' | 'see' | 'calendar' | 'days' | 'done'

/** Device-local, like the dismissed update: it must not travel in backups. */
const GUIDE_KEY = 'daftar.guide'

let step: GuideStep = (() => {
  try {
    const saved = localStorage.getItem(GUIDE_KEY) as GuideStep | null
    if (saved) return saved
  } catch { /* storage unavailable: decided from the notebook each time */ }
  return getState().employees.length ? 'done' : 'setup'
})()
const subs = new Set<() => void>()

export function setGuide(next: GuideStep) {
  step = next
  try { localStorage.setItem(GUIDE_KEY, next) } catch { /* it starts over next time */ }
  subs.forEach((f) => f())
}
// someone who already keeps people here isn't new, also after deleting them all later
if (step === 'done') setGuide('done')

/** The step to show. With nobody in the notebook (deleted half-way), it is back to adding someone. */
export function useGuide(): GuideStep {
  const at = useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => step)
  const { employees } = useStore()
  return (at === 'clock' || at === 'see') && !employees.length ? 'add' : at
}

/** Whose page the last step opens: someone on the clock if there is one. `people` comes sorted. */
export const guidePerson = (people: Employee[], entries: Entry[]): Employee | undefined =>
  people.find((e) => openEntry(entries, e.id)) ?? people[0]
