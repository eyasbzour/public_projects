import { onDevice } from './onDevice'
import { getState, openEntry, useStore } from './store'
import type { Employee, Entry } from './types'

/**
 * The first-run guide: set the pay, add someone, clock them in, see the pay add up, and where the
 * calendar adds a forgotten shift ('days' is its last word, once a day was opened). It points at
 * the app's own buttons and moves on as they are used (components/Guide.tsx). Settings replays it.
 */
export type GuideStep = 'setup' | 'add' | 'clock' | 'see' | 'calendar' | 'days' | 'done'

export type Tab = 'today' | 'calendar' | 'employees' | 'settings'

/** The tab a step needs you to go to, or null when it can be done here. Adding works on Today only while it is empty. */
export function guideTab(step: GuideStep, tab: Tab, people: number): Tab | null {
  if (step === 'setup' || step === 'days' || step === 'done' || (step === 'add' && tab === 'employees')) return null
  const at = step === 'calendar' ? 'calendar' : step === 'see' || (step === 'add' && people) ? 'employees' : 'today'
  return at === tab ? null : at
}

const step = onDevice<GuideStep>('daftar.guide', (saved) => (saved as GuideStep | null) ?? (getState().employees.length ? 'done' : 'setup'))
export const setGuide = step.set
// someone who already keeps people here isn't new, also after deleting them all later
if (step.get() === 'done') setGuide('done')

/** The step to show. With nobody in the notebook (deleted half-way), it is back to adding someone. */
export function useGuide(): GuideStep {
  const at = step.use()
  const { employees } = useStore()
  return (at === 'clock' || at === 'see') && !employees.length ? 'add' : at
}

/** Whose page the last step opens: someone on the clock if there is one. `people` comes sorted. */
export const guidePerson = (people: Employee[], entries: Entry[]): Employee | undefined =>
  people.find((e) => openEntry(entries, e.id)) ?? people[0]
