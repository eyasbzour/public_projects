import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { translator } from './i18n'
import { WIDGET_STATE_FILE } from './nativeFiles'
import { isLive } from './pay'
import type { State } from './types'

/** Localized widget sub-line patterns; {n} stays in and the widget provider substitutes it. */
export type WidgetSubStrings = { none: string; many: string; more: string }

export type WidgetSnapshot = {
  updatedAt: string
  onClock: { name: string; since: string }[]
  // Patterns substituted by the provider; empty = provider English fallback (pre-localization snapshots).
  subNone: string
  subMany: string
  subMore: string
}

/** Who is on the clock right now, as the home-screen widget reads it from its snapshot file. */
export function widgetSnapshot(state: State, sub: WidgetSubStrings, now = new Date()): WidgetSnapshot {
  const names = new Map(state.employees.map((e) => [e.id, e.name]))
  const t = now.getTime()
  return {
    updatedAt: now.toISOString(),
    onClock: state.entries
      .filter((e) => isLive(e, t))
      .map((e) => ({ name: names.get(e.empId) ?? '?', since: e.start ?? '' })),
    subNone: sub.none,
    subMany: sub.many,
    subMore: sub.more,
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
  const t = translator(state.settings.lang)
  const sub: WidgetSubStrings = { none: t('widget.none'), many: t('widget.many'), more: t('widget.more') }
  const snap = widgetSnapshot(state, sub)
  const key = JSON.stringify({ onClock: snap.onClock, subNone: snap.subNone, subMany: snap.subMany, subMore: snap.subMore })
  if (key === lastKey) return
  lastKey = key
  try {
    await Filesystem.writeFile({
      path: WIDGET_STATE_FILE,
      data: JSON.stringify(snap),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    })
  } catch { /* the widget is a picture of the app, never a requirement for it */ }
}
