import { Capacitor, registerPlugin } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { NATIVE_STATE_FILE, PENDING_CLOSURES_FILE, readPrivateText } from './nativeFiles'
import { autoCloseEnd, isOpen } from './pay'
import { closeEntries, getState } from './store'
import type { WidgetSubStrings } from './widget'
import type { Entry, State } from './types'

/** The native background worker (Android), which watches the snapshot below. */
const DaftarBackground = registerPlugin<{ configure: () => Promise<void> }>('DaftarBackground')

export type NativeSnapshot = {
  updatedAt: string
  autoOutHrs: number
  remindAt: string
  remindTitle: string
  // Widget patterns ({n} unsubstituted) the worker copies into widget-state.json; empty = provider English fallback.
  subNone: string
  subMany: string
  subMore: string
  // The half-day marks for 12-hour times in widget-state.json; both empty on a 24-hour clock.
  am: string
  pm: string
  entries: { id: string; empId: string; date: string; start?: string; keepOpen?: true }[]
  employees: { id: string; name: string }[]
}

/** What the background worker needs from the notebook: the open shifts, not the years of closed ones. */
export function nativeSnapshot(state: State, now = new Date()): NativeSnapshot {
  return {
    updatedAt: now.toISOString(),
    autoOutHrs: state.settings.autoOutHrs,
    remindAt: state.settings.remindAt,
    remindTitle: '', // filled by the caller, who knows the language
    subNone: '', // filled by the caller, who knows the language
    subMany: '',
    subMore: '',
    am: '',
    pm: '',
    entries: state.entries.filter(isOpen).map((e) => ({ id: e.id, empId: e.empId, date: e.date, start: e.start, keepOpen: e.keepOpen })),
    employees: state.employees.map((e) => ({ id: e.id, name: e.name })),
  }
}

let lastKey = ''

/**
 * Leaves the snapshot where the Android background worker can read it, and makes sure the
 * worker is scheduled. The worker cannot read the notebook itself (it lives in the WebView),
 * so the app hands it a copy on every change; the worker closes shifts past the cap into a
 * pending file, and posting reminders is its job, not the web's.
 */
export async function syncBackground(state: State, remindTitle: string, sub: WidgetSubStrings) {
  if (Capacitor.getPlatform() !== 'android') return
  const snap = { ...nativeSnapshot(state), remindTitle, subNone: sub.none, subMany: sub.many, subMore: sub.more, am: sub.am, pm: sub.pm }
  const key = JSON.stringify({ a: snap.autoOutHrs, r: snap.remindAt, t: snap.remindTitle, w: [snap.subNone, snap.subMany, snap.subMore, snap.am, snap.pm], e: snap.entries, p: snap.employees })
  if (key === lastKey) return
  lastKey = key
  try {
    await Filesystem.writeFile({ path: NATIVE_STATE_FILE, data: JSON.stringify(snap), directory: Directory.Data, encoding: Encoding.UTF8 })
  } catch { /* the worker reads the previous snapshot; the next change rewrites it */ }
  try { await DaftarBackground.configure() }
  catch { /* no worker on this build: the on-open checks still apply */ }
}

/**
 * Applies closures the background worker found while the app was closed. Ends are recomputed
 * against the current cap rather than trusted from the file, so a cap changed in the meantime
 * wins. The pending file is cleared either way. Returns the shifts it closed, as they were.
 */
export async function applyPendingClosures(): Promise<Entry[]> {
  if (Capacitor.getPlatform() !== 'android') return []
  let raw: string
  try {
    raw = await readPrivateText(PENDING_CLOSURES_FILE)
  } catch { return [] }
  let closed: Entry[] = []
  try {
    const parsed = JSON.parse(raw) as { closures?: { id: string; end: string }[] }
    const state = getState()
    const cap = state.settings.autoOutHrs
    const live = new Map(state.entries.filter(isOpen).map((e) => [e.id, e]))
    const ends = (parsed.closures ?? []).flatMap(({ id }) => {
      const e = live.get(id)
      const end = e ? autoCloseEnd(e, cap, Date.now()) : null
      return end ? [{ id, end }] : []
    })
    if (ends.length) closed = closeEntries(ends)
  } catch { /* a damaged pending file is dropped below, like a spent one */ }
  await Filesystem.deleteFile({ path: PENDING_CLOSURES_FILE, directory: Directory.Data }).catch(() => {})
  return closed
}
