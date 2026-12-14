import { useSyncExternalStore } from 'react'

/**
 * A choice kept on this device only, so never in backups. `start` makes the first value from what
 * was saved: null when nothing was, undefined when the storage can't be read. A save that fails is
 * not worth saying: the choice holds until the app closes, and is only asked for again after that.
 */
export function onDevice<T>(key: string, start: (saved: string | null | undefined) => T, text: (value: T) => string = String) {
  const read = () => { try { return localStorage.getItem(key) } catch { return undefined } }
  let value = start(read())
  const subs = new Set<() => void>()
  const get = () => value
  return {
    get,
    set(next: T) {
      value = next
      try { localStorage.setItem(key, text(next)) } catch { /* see above */ }
      subs.forEach((f) => f())
    },
    use: () => useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), get),
  }
}
