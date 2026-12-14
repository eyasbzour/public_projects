import { Capacitor, registerPlugin } from '@capacitor/core'
import { formatters } from './i18n'
import { deletePrivateFile, readPrivateText, WIDGET_OUTS_FILE } from './nativeFiles'
import { isOpen } from './pay'
import { clockOut, type ClockedOut } from './store'
import { hasTrouble, setTrouble } from './trouble'
import type { State } from './types'

/**
 * The Android side of the clock: the home-screen widget, the evening reminder and the check that runs
 * them while the app is closed. `configure` hands it what it goes by and rejects when that, or
 * drawing the widget from it, could not be done (DaftarBackgroundPlugin.java).
 */
const DaftarBackground = registerPlugin<{ configure: (o: { snapshot: string }) => Promise<void> }>('DaftarBackground')

export type NativeSnapshot = {
  autoOutHrs: number
  remindAt: string
  remindTitle: string
  /**
   * The widget's wording in the app's language, which the check passes on whole to the widget: {n}
   * stays in for it to fill. `am` and `pm` are empty on a 24-hour clock.
   */
  words: { subNone: string; subMany: string; out: string; undo: string; failed: string; am: string; pm: string }
  entries: { id: string; empId: string; date: string; start: string; keepOpen?: true }[]
  employees: { id: string; name: string }[]
}

/** What the Android side needs from the notebook: the open shifts, not the years of closed ones. */
export function nativeSnapshot({ settings, entries, employees }: State): NativeSnapshot {
  const { t, am, pm } = formatters(settings)
  const twelve = settings.clock === 12
  return {
    autoOutHrs: settings.autoOutHrs,
    remindAt: settings.remindAt,
    remindTitle: t('remind.title'),
    words: {
      subNone: t('widget.none'), subMany: t('widget.many'), out: t('widget.out'), undo: t('common.undo'), failed: t('widget.failed'),
      am: twelve ? am : '', pm: twelve ? pm : '',
    },
    entries: entries.filter(isOpen).map((e) => ({ id: e.id, empId: e.empId, date: e.date, start: e.start!, keepOpen: e.keepOpen })),
    employees: employees.map((e) => ({ id: e.id, name: e.name })),
  }
}

let handed = ''

/** Hands the Android side the open shifts and its wording whenever they change. */
export async function syncBackground(state: State) {
  if (Capacitor.getPlatform() !== 'android') return
  const snapshot = JSON.stringify(nativeSnapshot(state))
  if (snapshot === handed) return
  handed = snapshot
  try {
    await DaftarBackground.configure({ snapshot })
    setTrouble('sync', false)
  } catch {
    handed = '' // the next change tries again
    setTrouble('sync', true)
  }
}

/**
 * Writes down the shifts clocked out on the widget, each at the moment Out was tapped. A shift ended
 * or deleted in the app meanwhile is left as it is. The widget's note goes once the notebook is saved.
 */
export async function applyWidgetOuts(): Promise<ClockedOut | null> {
  if (Capacitor.getPlatform() !== 'android') return null
  let raw: string | null
  try {
    raw = await readPrivateText(WIDGET_OUTS_FILE)
  } catch {
    setTrouble('outs', true) // kept: the next opening may be able to read it
    return null
  }
  if (raw == null) return null
  let out: ClockedOut | null = null
  try {
    const tapped = new Map(Object.entries(JSON.parse(raw) as Record<string, number>))
    out = clockOut([...tapped.keys()], (id) => new Date(tapped.get(id)!))
  } catch { setTrouble('outs', true) /* damaged: no use keeping */ }
  if (!hasTrouble('save')) await deletePrivateFile(WIDGET_OUTS_FILE).catch(() => {}) // applied already, so a second time changes nothing
  return out
}
