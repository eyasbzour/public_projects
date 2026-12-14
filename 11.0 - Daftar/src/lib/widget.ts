import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { formatters } from './i18n'
import { WIDGET_STATE_FILE } from './nativeFiles'
import { isLive } from './pay'
import { setTrouble } from './trouble'
import type { State } from './types'

/**
 * The widget's wording: its sub-line patterns ({n} stays in and the widget provider substitutes
 * it), its button and the one that takes it back, what it says when a tap could not be saved, and the half-day marks for times, which are empty on a 24-hour clock.
 */
export type WidgetSubStrings = { none: string; many: string; out: string; undo: string; failed: string; am: string; pm: string }

export function widgetStrings(state: State): WidgetSubStrings {
  const { t, am, pm } = formatters(state.settings)
  const twelve = state.settings.clock === 12
  return { none: t('widget.none'), many: t('widget.many'), out: t('widget.out'), undo: t('common.undo'), failed: t('widget.failed'), am: twelve ? am : '', pm: twelve ? pm : '' }
}

export type WidgetSnapshot = {
  updatedAt: string
  onClock: { id: string; empId: string; name: string; since: string }[]
  // Patterns substituted by the provider; empty = provider English fallback (pre-localization snapshots).
  subNone: string
  subMany: string
  out: string
  undo: string
  failed: string
  // the half-day marks, for the time of a clock-out on the widget
  am: string
  pm: string
}

/** Who is on the clock right now, as the home-screen widget reads it from its snapshot file. */
export function widgetSnapshot(state: State, sub: WidgetSubStrings, now = new Date()): WidgetSnapshot {
  const f = formatters(state.settings)
  const names = new Map(state.employees.map((e) => [e.id, e.name]))
  const t = now.getTime()
  return {
    updatedAt: now.toISOString(),
    onClock: state.entries
      .filter((e) => isLive(e, t))
      .map((e) => ({ id: e.id, empId: e.empId, name: names.get(e.empId) ?? '?', since: f.time(e.start!) })),
    subNone: sub.none,
    subMany: sub.many,
    out: sub.out,
    undo: sub.undo,
    failed: sub.failed,
    am: sub.am,
    pm: sub.pm,
  }
}

let lastKey = ''

/**
 * Leaves the snapshot where the Android widget can read it. The widget does not read the app's
 * notebook itself, so the app writes it on every clock change; the widget refreshes from the
 * file on its own schedule and when tapped. Native only; a failure is said over the screen.
 */
export async function syncWidget(state: State) {
  if (!Capacitor.isNativePlatform()) return
  const snap = widgetSnapshot(state, widgetStrings(state))
  const key = JSON.stringify({ ...snap, updatedAt: '' })
  if (key === lastKey) return
  lastKey = key
  try {
    await Filesystem.writeFile({
      path: WIDGET_STATE_FILE,
      data: JSON.stringify(snap),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    })
    setTrouble('sync', false)
  } catch {
    lastKey = '' // the next change tries again
    setTrouble('sync', true)
  }
}
