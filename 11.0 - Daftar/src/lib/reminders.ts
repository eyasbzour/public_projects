import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { syncBackground } from './background'
import type { State } from './types'

/**
 * Keeps the still-on-the-clock reminder working. The posting itself is the Android background
 * check's job (it runs whether the app is open or not, and catches up the same evening);
 * the web's part is handing that check what it goes by, and making sure notifications are
 * allowed. On the web version there are no notifications.
 */
let cancelledOld = false

export async function syncReminders(state: State) {
  if (Capacitor.getPlatform() !== 'android') return
  await syncBackground(state) // first: asking for permission can take its time, and a later change must not be overtaken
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
  } catch { /* denied or unavailable: the check simply posts nothing */ }
}
