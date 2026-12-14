import { Capacitor } from '@capacitor/core'
import { autoBackupName, backupJson, parseAutoBackupName, readBackup } from './backup'
import { AUTO_BACKUPS_DIR, deletePrivateFile, listPrivateFiles, readPrivateText, writeNewPrivateText } from './nativeFiles'
import { setTrouble } from './trouble'
import type { State } from './types'

const KEEP = 5
const DAY_MS = 20 * 60 * 60 * 1000 // about once a day, not on every open

export type AutoBackup = { name: string; at: number }

/** Automatic backups on this phone, newest first; none on the web version. Throws when they can't be listed. */
export async function listAutoBackups(): Promise<AutoBackup[]> {
  if (!Capacitor.isNativePlatform()) return []
  return (await listPrivateFiles(AUTO_BACKUPS_DIR))
    .map((name) => ({ name, at: parseAutoBackupName(name) }))
    .filter((f): f is AutoBackup => f.at !== null)
    .sort((a, b) => b.at - a.at)
}

/**
 * Saves an automatic backup if the newest one is old, then drops all but the newest few.
 * An empty notebook is not saved: if the data were ever lost, blank copies would push the good ones out.
 * Kept in app-private storage: invisible to other apps, and only Daftar itself lists it.
 * A failure is said over the screen, and the next opening tries again: it never stops anyone using the app.
 */
export async function maybeAutoBackup(state: State, version: string, now = new Date()) {
  if (!Capacitor.isNativePlatform() || (!state.employees.length && !state.entries.length)) return
  const keep = async (autos: AutoBackup[]) => {
    for (const old of autos.slice(KEEP)) await deletePrivateFile(`${AUTO_BACKUPS_DIR}/${old.name}`).catch(() => {})
  }
  try {
    const autos = await listAutoBackups()
    if (autos[0] && now.getTime() - autos[0].at < DAY_MS) return await keep(autos)
    const name = autoBackupName(now)
    await writeNewPrivateText(`${AUTO_BACKUPS_DIR}/${name}`, backupJson(state, version, now))
    setTrouble('backup', false)
    await keep([{ name, at: now.getTime() }, ...autos])
  } catch { setTrouble('backup', true) }
}

/** Reads one automatic backup back through the same checks as a saved file. */
export async function readAutoBackup(name: string) {
  return readBackup((await readPrivateText(`${AUTO_BACKUPS_DIR}/${name}`)) ?? '')
}
