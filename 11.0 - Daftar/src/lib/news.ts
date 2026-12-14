import { useSyncExternalStore } from 'react'
import { Capacitor } from '@capacitor/core'
import { firstStart } from './store'
import { APP_VERSION, isNewer } from './update'

/** What each release added, newest first. Every feature has a demo in components/demos.tsx. */
export type Feature = 'widgetOut' | 'autoOut' | 'remind' | 'widget' | 'backups' | 'bizName'
const NEWS: { version: string; features: Feature[] }[] = [
  { version: '1.1.24', features: ['widgetOut'] },
  { version: '1.1.22', features: ['widget', 'autoOut', 'remind', 'backups', 'bizName'] },
]
/** Only the Android app can do these. */
const ANDROID: Feature[] = ['widgetOut', 'widget', 'remind', 'backups']

/** The features added after version `since`, or all of them. */
export const newsSince = (since = '0', android = Capacitor.getPlatform() === 'android') =>
  NEWS.filter((n) => isNewer(n.version, since)).flatMap((n) => n.features).filter((f) => android || !ANDROID.includes(f))

/** The version whose news was last seen or waved away. Device-local: it must not travel in backups. */
const SEEN_KEY = 'daftar.newsSeen'
/** The last release that didn't keep SEEN_KEY: a notebook without the key was last opened on it, or before. */
const BEFORE_NEWS = '1.1.20'

let seen: string = (() => {
  try {
    const saved = localStorage.getItem(SEEN_KEY)
    if (saved) return saved
  } catch { return APP_VERSION } // storage unavailable: no news rather than the same news every time
  return firstStart ? APP_VERSION : BEFORE_NEWS
})()
const subs = new Set<() => void>()

export function markNewsSeen() {
  seen = APP_VERSION
  try { localStorage.setItem(SEEN_KEY, seen) } catch { /* asked again next time */ }
  subs.forEach((f) => f())
}
if (seen === APP_VERSION || !newsSince(seen).length) markNewsSeen()

/** What this phone's owner hasn't been told about yet. */
export function useUnseenNews(): Feature[] {
  return newsSince(useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => seen))
}
