import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'

// The app's own files on an Android phone, which no other app sees. The rest of them are written and
// read by the Android side alone (CapWorkerLogic.java has their names, this one included).
export const WIDGET_OUTS_FILE = 'widget-outs.json'
export const AUTO_BACKUPS_DIR = 'daftar-backups'

const at = (path: string) => ({ path, directory: Directory.Data })
/** What the Filesystem plugin calls a file that isn't there, unlike one that can't be read. */
const isMissing = (e: unknown) => (e as { code?: string })?.code === 'OS-PLUG-FILE-0008'

/** The text of a file, or null when there is none. Throws when there is one and it can't be read. */
export async function readPrivateText(path: string): Promise<string | null> {
  try {
    const { data } = await Filesystem.readFile({ ...at(path), encoding: Encoding.UTF8 })
    return data as string // a Blob only on the web, where these files don't exist
  } catch (e) {
    if (isMissing(e)) return null
    throw e
  }
}

/** Writes a file that isn't there yet, whole or not at all. Throws when it could not. */
export async function writeNewPrivateText(path: string, data: string) {
  try {
    await Filesystem.writeFile({ ...at(path), data, encoding: Encoding.UTF8, recursive: true })
  } catch (e) {
    await deletePrivateFile(path).catch(() => {}) // half a file would pass for a whole one
    throw e
  }
}

export const deletePrivateFile = (path: string) => Filesystem.deleteFile(at(path))

/** The names in a folder, none when there is no such folder yet. Throws when it can't be read. */
export async function listPrivateFiles(path: string): Promise<string[]> {
  try {
    return (await Filesystem.readdir(at(path))).files.map((f) => f.name)
  } catch (e) {
    if (isMissing(e)) return []
    throw e
  }
}
