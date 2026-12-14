import { useSyncExternalStore } from 'react'

/**
 * What could not be saved or read, the gravest first, for the bar over the screen to say (TroubleBar
 * in App.tsx): the last save, the notebook itself, the notebook's file (so its spare copy is shown),
 * clock-outs left by the widget, the automatic backup, and what the widget and reminders go by.
 */
const KINDS = ['save', 'lost', 'read', 'outs', 'backup', 'sync'] as const
export type Trouble = (typeof KINDS)[number]

let on: readonly Trouble[] = []
const subs = new Set<() => void>()

export function setTrouble(kind: Trouble, is: boolean) {
  if (on.includes(kind) === is) return
  on = is ? [...on, kind] : on.filter((k) => k !== kind)
  subs.forEach((f) => f())
}

export const hasTrouble = (kind: Trouble) => on.includes(kind)

export function useTrouble(): Trouble | undefined {
  const all = useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => on)
  return KINDS.find((k) => all.includes(k))
}
