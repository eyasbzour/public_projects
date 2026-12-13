import { useSyncExternalStore } from 'react'
import { Capacitor, CapacitorHttp } from '@capacitor/core'

/** Version of this build, from package.json (see vite.config.ts). */
export const APP_VERSION = __APP_VERSION__

/** The developer's GitHub profile: the owner of the repo releases come from. */
export const DEVELOPER_URL = `https://github.com/${__UPDATE_REPO__.split('/')[0]}`
export const DEVELOPER_HANDLE = __UPDATE_REPO__.split('/')[0]
export const DEVELOPER_PHONE = '+972595226893'

const LATEST_URL = `https://api.github.com/repos/${__UPDATE_REPO__}/releases/latest`
const APK_MIME = 'application/vnd.android.package-archive'

type Release = { version: string; url: string; size: number }

export type UpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'latest' }
  | { status: 'checkFailed' }
  // `detail` is what the phone said went wrong, shown small under the error so a failure can be traced;
  // `opened` means the installer was handed the file, which is where Android asks about installs
  | ({ status: 'available'; error?: 'download' | 'install'; detail?: string; opened?: boolean } & Release)
  | ({ status: 'downloading'; progress: number } & Release)

let state: UpdateState = { status: 'idle' }
let lastCheck = 0
const subs = new Set<() => void>()
const set = (s: UpdateState) => {
  state = s
  subs.forEach((f) => f())
}

export function useUpdate() {
  return useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => state)
}

/** True when version a is higher than b ("1.10.0" > "1.9.3"). */
export function isNewer(a: string, b: string) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0)
  return false
}

/**
 * Asks GitHub for the latest release. `quiet` is for the automatic check: a failure there
 * (usually no internet) stays silent instead of showing an error nobody asked about.
 */
export async function checkForUpdate({ quiet = false } = {}) {
  if (state.status === 'checking' || state.status === 'downloading') return
  if (!quiet) set({ status: 'checking' })
  try {
    const res = await fetch(LATEST_URL, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
    lastCheck = Date.now()
    if (res.status === 404) return set({ status: 'latest' }) // no release published yet
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
    const rel = await res.json()
    const version = String(rel.tag_name ?? '').replace(/^v/, '')
    const apk = (rel.assets ?? []).find((a: { name: string }) => a.name.endsWith('.apk'))
    set(apk && isNewer(version, APP_VERSION)
      ? { status: 'available', version, url: apk.browser_download_url, size: apk.size }
      : { status: 'latest' })
  } catch {
    set(quiet ? { status: 'idle' } : { status: 'checkFailed' })
  }
}

/** Re-check when the app comes back to the foreground, at most every 6 hours. */
export function checkIfStale() {
  if (Date.now() - lastCheck > 6 * 3600_000) void checkForUpdate({ quiet: true })
}

// The version whose update banner was dismissed. Device-local UI preference like PeriodPicker's
// key: kept on this phone only, so it must NOT travel in backups.
export const UPDATE_DISMISSED_KEY = 'daftar.updateDismissed'

// In-memory copy set by dismissUpdate: authoritative for this session (so dismissal holds
// even when the storage write fails, private mode etc.), while storage is the cold-start
// source that makes it survive restarts.
let dismissedInMemory: string | null = null

function readDismissedVersion(): string | null {
  if (dismissedInMemory !== null) return dismissedInMemory
  try { return localStorage.getItem(UPDATE_DISMISSED_KEY) } catch { return null }
}

export function isDismissed(version: string) {
  return version !== '' && readDismissedVersion() === version
}

export function dismissUpdate(version: string) {
  dismissedInMemory = version
  try { localStorage.setItem(UPDATE_DISMISSED_KEY, version) } catch { /* storage unavailable: in-memory mirror above still dismisses for this session */ }
  set({ ...state })
}

/** Downloads the new APK (reusing a complete earlier download) and opens the system installer. */
export async function installUpdate() {
  if (state.status !== 'available') return
  const rel: Release = { version: state.version, url: state.url, size: state.size }
  if (!Capacitor.isNativePlatform()) {
    window.open(rel.url, '_blank')
    return
  }
  const [{ Filesystem, Directory }, { FileTransfer }, { FileOpener }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/file-transfer'),
    import('@capacitor-community/file-opener'),
  ])
  const path = `daftar-${rel.version}.apk`
  const { uri } = await Filesystem.getUri({ directory: Directory.Cache, path })

  const have = await Filesystem.stat({ directory: Directory.Cache, path }).catch(() => null)
  if (!have || have.size !== rel.size) {
    set({ status: 'downloading', progress: 0, ...rel })
    const progress = await FileTransfer.addListener('progress', (p) => {
      const total = p.lengthComputable ? p.contentLength : rel.size
      if (total > 0) set({ status: 'downloading', progress: Math.min(1, p.bytes / total), ...rel })
    })
    try {
      await FileTransfer.downloadFile({ url: rel.url, path: uri, progress: true })
    } catch (err) {
      // On Android 8 to 10 the transfer plugin wants the shared-storage permission even for the
      // app's own cache, and the app does not ask for it, so it is refused there every time.
      // Fetch the file natively instead (no progress, but it is small) and write it ourselves.
      if (!isPermissionError(err)) return failed(rel, path, 'download', err)
      try {
        const res = await CapacitorHttp.get({ url: rel.url, responseType: 'blob' })
        if (res.status !== 200 || typeof res.data !== 'string') throw new Error(`HTTP ${res.status}`)
        await Filesystem.writeFile({ directory: Directory.Cache, path, data: res.data })
      } catch (err2) {
        return failed(rel, path, 'download', err2)
      }
    } finally {
      await progress.remove()
    }
  }

  try {
    await FileOpener.open({ filePath: uri, contentType: APK_MIME })
    set({ status: 'available', opened: true, ...rel })
  } catch (err) {
    set({ status: 'available', error: 'install', detail: describe(err), ...rel })
  }
}

/** The transfer plugin's "permission denied" (OS-PLUG-FLTR-0006). */
const isPermissionError = (err: unknown) => /FLTR-0006|permission/i.test(describe(err))

/** The plugin's own code and message, as short as they come, for the line under the error. */
function describe(err: unknown) {
  const e = err as { code?: string; message?: string } | undefined
  return [e?.code, e?.message ?? String(err)].filter(Boolean).join(': ').slice(0, 160)
}

async function failed(rel: Release, path: string, error: 'download', err: unknown) {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await Filesystem.deleteFile({ directory: Directory.Cache, path }).catch(() => {})
  set({ status: 'available', error, detail: describe(err), ...rel })
}
