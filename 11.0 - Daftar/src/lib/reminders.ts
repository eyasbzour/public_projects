import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { syncBackground } from './background'
import { translator } from './i18n'
import type { State } from './types'

/**
 * Keeps the still-on-the-clock reminder working. The posting itself is the Android background
 * worker's job (it runs whether the app is open or not, and catches up the same evening);
 * the web's part is making sure notifications are allowed, and that the snapshot the worker
 * reads is fresh. On the web version there are no notifications.
 */
let cancelledOld = false

export async function syncReminders(state: State) {
  if (Capacitor.getPlatform() !== 'android') return
  try {
    // Notifications scheduled by 1.1.21 (7717/7718) outlive their code; the worker (7719) replaced them.
    if (!cancelledOld) {
      await LocalNotifications.cancel({ notifications: [{ id: 7717 }, { id: 7718 }] })
      cancelledOld = true
    }
    if (state.settings.remindAt) {
      const perm = await LocalNotifications.checkPermissions()
      if (perm.display === 'prompt') await LocalNotifications.requestPermissions()
    }
  } catch { /* denied or unavailable: the worker simply posts nothing */ }
  const t = translator(state.settings.lang)
  await syncBackground(state, t('remind.title'), { none: t('widget.none'), many: t('widget.many'), more: t('widget.more') })
}
