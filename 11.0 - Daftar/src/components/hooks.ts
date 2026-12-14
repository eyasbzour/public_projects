import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { App as CapApp, type BackButtonListenerEvent, type URLOpenListenerEvent } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'

/* A window this wide gets the desktop layout (desk.css); phones, held sideways too, are narrower. */
const desk = matchMedia('(min-width: 1080px)')
const mark = () => document.documentElement.toggleAttribute('data-desk', desk.matches)
mark()
desk.addEventListener('change', mark)
export const isDesk = () => desk.matches
export const useDesk = () => useSyncExternalStore((cb) => (desk.addEventListener('change', cb), () => desk.removeEventListener('change', cb)), isDesk)

/* Android back button: open sheets and select modes register a closer here; App pops the newest first. */
export const backStack: (() => void)[] = []

/** While `on`, Android back calls `close` instead of leaving the page. */
export function useBack(on: boolean, close: () => void) {
  const ref = useRef(close)
  useEffect(() => { ref.current = close })
  useEffect(() => {
    if (!on) return
    const fn = () => ref.current()
    backStack.push(fn)
    return () => {
      const i = backStack.indexOf(fn)
      if (i >= 0) backStack.splice(i, 1)
    }
  }, [on])
}

type AppEvents = { backButton: BackButtonListenerEvent; resume: void; appUrlOpen: URLOpenListenerEvent }

/** Calls `fn`, as it was last rendered, when the Android app has this event. Never on the web version. */
export function useAppEvent<K extends keyof AppEvents>(name: K, fn: (e: AppEvents[K]) => void) {
  const ref = useRef(fn)
  useEffect(() => { ref.current = fn })
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener(name as 'appUrlOpen', (e) => ref.current(e as AppEvents[K]))
    return () => void sub.then((s) => s.remove())
  }, [name])
}

/** Re-render on an interval, for live shift timers. */
export function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}
