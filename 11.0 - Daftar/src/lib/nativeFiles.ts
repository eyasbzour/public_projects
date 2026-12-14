import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'

// File names shared with the Android side (CapWorkerLogic constants) — keep in sync.
export const NATIVE_STATE_FILE = 'native-state.json'
export const PENDING_CLOSURES_FILE = 'pending-closures.json'
export const WIDGET_STATE_FILE = 'widget-state.json'
export const WIDGET_OUTS_FILE = 'widget-outs.json'
export const AUTO_BACKUPS_DIR = 'daftar-backups'

/** The text of a file in the app's private storage. Throws when there is none. */
export async function readPrivateText(path: string): Promise<string> {
  const { data } = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 })
  return data as string // a Blob only on the web, where these files don't exist
}
