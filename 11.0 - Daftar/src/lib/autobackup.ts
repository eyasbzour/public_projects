import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { autoBackupName, backupJson, parseAutoBackupName, readBackup } from './backup'
import { AUTO_BACKUPS_DIR, readPrivateText } from './nativeFiles'
import type { State } from './types'

const KEEP = 5
const DAY_MS = 20 * 60 * 60 * 1000 // about once a day, not on every open

export type AutoBackup = { name: string; at: number }

const ensureDir = async () => {
  try { await Filesystem.mkdir({ path: AUTO_BACKUPS_DIR, directory: Directory.Data, recursive: true }) }
  catch { /* already there */ }
}

/** Automatic backups on this phone, newest first. Empty on the web version and on any failure. */
export async function listAutoBackups(): Promise<AutoBackup[]> {
  if (!Capacitor.isNativePlatform()) return []
  try {
    await ensureDir()
    const { files } = await Filesystem.readdir({ path: AUTO_BACKUPS_DIR, directory: Directory.Data })
    return files
      .map((f) => ({ name: f.name, at: parseAutoBackupName(f.name) }))
      .filter((f): f is AutoBackup => f.at !== null)
      .sort((a, b) => b.at - a.at)
  } catch { return [] }
}

/**
 * Saves an automatic backup if the newest one is old, then drops all but the newest few.
 * An empty notebook is not saved: if the data were ever lost, blank copies would push the good ones out.
 * Kept in app-private storage: invisible to other apps, and only Daftar itself lists it.
 * Failures are swallowed: an automatic copy must never get in the way of using the app.
 */
export async function maybeAutoBackup(state: State, version: string, now = new Date()) {
  if (!Capacitor.isNativePlatform() || (!state.employees.length && !state.entries.length)) return
  try {
    const autos = await listAutoBackups()
    if (autos[0] && now.getTime() - autos[0].at < DAY_MS) {
      // a fresh newest copy skips the save below, but an over-long list still gets pruned to KEEP
      for (const old of autos.slice(KEEP)) {
        await Filesystem.deleteFile({ path: `${AUTO_BACKUPS_DIR}/${old.name}`, directory: Directory.Data }).catch(() => {})
      }
      return
    }
    await Filesystem.writeFile({
      path: `${AUTO_BACKUPS_DIR}/${autoBackupName(now)}`,
      data: backupJson(state, version, now),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    })
    for (const old of autos.slice(KEEP - 1)) {
      await Filesystem.deleteFile({ path: `${AUTO_BACKUPS_DIR}/${old.name}`, directory: Directory.Data }).catch(() => {})
    }
  } catch { /* discussed above: never in the way */ }
}

/** Reads one automatic backup back through the same checks as a saved file. */
export async function readAutoBackup(name: string) {
  return readBackup(await readPrivateText(`${AUTO_BACKUPS_DIR}/${name}`))
}
