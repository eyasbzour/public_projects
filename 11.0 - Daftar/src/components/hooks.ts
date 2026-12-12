import { useEffect, useRef, useState } from 'react'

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

/** Re-render on an interval, for live shift timers. */
export function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}
