import type { Page } from '@playwright/test'

/**
 * Makes the page believe it runs in the Android app: a stand-in for the bridge Capacitor injects
 * there, with the app's private files kept in sessionStorage. Calls answer in the shape the real
 * plugins do (readFile resolves to `{ data }`, not to the text), which is what native-only code
 * has to be tested against. While sessionStorage has FULL_KEY, the phone is full and no file can be written. Only what the app uses is here; anything else rejects.
 */
export async function fakeAndroid(page: Page, files: Record<string, string> = {}) {
  await page.route('https://api.github.com/**', (route) => route.abort()) // no update check
  await page.addInitScript(({ files, key, full }) => {
    const read = () => JSON.parse(sessionStorage.getItem(key) ?? 'null') as Record<string, string>
    const write = (f: Record<string, string>) => sessionStorage.setItem(key, JSON.stringify(f))
    if (!read()) write(files)
    const isFull = () => sessionStorage.getItem(full) != null
    const missing = () => Promise.reject(Object.assign(new Error('File does not exist.'), { code: 'OS-PLUG-FILE-0008' }))
    const calls: Record<string, (o: { path: string; data: string; snapshot: string }) => Promise<unknown>> = {
      'Filesystem.mkdir': async () => {},
      'Filesystem.readdir': async ({ path }) => ({
        files: Object.keys(read()).filter((p) => p.startsWith(`${path}/`)).map((p) => ({ name: p.slice(path.length + 1), type: 'file' })),
      }),
      'Filesystem.readFile': async ({ path }) => (path in read() ? { data: read()[path] } : missing()),
      'Filesystem.writeFile': async ({ path, data }) => { if (isFull()) throw new Error('ENOSPC'); write({ ...read(), [path]: data }); return { uri: path } },
      'Filesystem.deleteFile': async ({ path }) => {
        const f = read()
        if (!(path in f)) return missing()
        delete f[path]
        write(f)
      },
      // DaftarBackgroundPlugin.java, short of drawing the widget
      'DaftarBackground.configure': async ({ snapshot }) => { if (isFull()) throw new Error('ENOSPC'); write({ ...read(), 'native-state.json': snapshot }) },
      'LocalNotifications.cancel': async () => {},
      'LocalNotifications.checkPermissions': async () => ({ display: 'granted' }),
    }
    const header = (name: string) => ({
      name,
      methods: Object.keys(calls).filter((k) => k.startsWith(`${name}.`)).map((k) => ({ name: k.slice(name.length + 1), rtype: 'promise' })),
    })
    Object.assign(window, {
      DaftarNotebook: { // NotebookPlugin.java
        read: () => read()['notebook.json'] ?? '',
        write: (text: string) => { if (isFull()) return false; write({ ...read(), 'notebook.json': text }); return true },
      },
      androidBridge: { postMessage() {} },
      Capacitor: {
        PluginHeaders: [
          header('Filesystem'), header('DaftarBackground'), header('LocalNotifications'),
          { name: 'App', methods: ['addListener', 'removeListener'].map((name) => ({ name, rtype: 'callback' })) },
        ],
        nativePromise: (plugin: string, method: string, options: { path: string; data: string; snapshot: string }) => calls[`${plugin}.${method}`](options),
        nativeCallback: async () => 'listener',
      },
    })
  }, { files, key: FILES_KEY, full: FULL_KEY })
}

const FILES_KEY = 'daftar.test-files'
export const FULL_KEY = 'daftar.test-full'

/** The app's private files as they are right now, by path. */
export const privateFiles = (page: Page) =>
  page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) ?? '{}') as Record<string, string>, FILES_KEY)
