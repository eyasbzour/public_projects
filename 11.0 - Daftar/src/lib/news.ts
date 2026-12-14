import { Capacitor } from '@capacitor/core'
import { onDevice } from './onDevice'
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

/** The last release that didn't keep what was seen: a notebook without it was last opened on that one, or before. */
const BEFORE_NEWS = '1.1.20'
/** The version whose news was last seen or waved away. With no storage to say, no news rather than the same every time. */
const seen = onDevice('daftar.newsSeen', (saved) => saved ?? (saved === undefined || firstStart ? APP_VERSION : BEFORE_NEWS))

export const markNewsSeen = () => seen.set(APP_VERSION)
if (seen.get() === APP_VERSION || !newsSince(seen.get()).length) markNewsSeen()

/** What this phone's owner hasn't been told about yet. */
export const useUnseenNews = (): Feature[] => newsSince(seen.use())
