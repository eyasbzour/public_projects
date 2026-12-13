import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { isLive } from './pay'
import type { State } from './types'

export type WidgetSnapshot = { updatedAt: string; onClock: { name: string; since: string }[] }

/** Who is on the clock right now, as the home-screen widget reads it from its snapshot file. */
export function widgetSnapshot(state: State, now = new Date()): WidgetSnapshot {
  const names = new Map(state.employees.map((e) => [e.id, e.name]))
  const t = now.getTime()
  return {
    updatedAt: now.toISOString(),
    onClock: state.entries
      .filter((e) => isLive(e, t))
      .map((e) => ({ name: names.get(e.empId) ?? '?', since: e.start ?? '' })),
  }
}

let lastKey = ''

/**
 * Leaves the snapshot where the Android widget can read it. The widget cannot open the app's
 * notebook itself, so the app writes it on every clock change; the widget refreshes from the
 * file on its own schedule and when tapped. Native only; failures are swallowed.
 */
export async function syncWidget(state: State) {
  if (!Capacitor.isNativePlatform()) return
  const snap = widgetSnapshot(state)
  const key = JSON.stringify(snap.onClock)
  if (key === lastKey) return
  lastKey = key
  try {
    await Filesystem.writeFile({
      path: 'widget-state.json',
      data: JSON.stringify(snap),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    })
  } catch { /* the widget is a picture of the app, never a requirement for it */ }
}
