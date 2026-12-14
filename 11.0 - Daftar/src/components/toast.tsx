import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useFmt, type Fmt } from '../lib/i18n'
import { entryMinutes } from '../lib/pay'
import { getState, type ClockedOut } from '../lib/store'

/** One short message at a time, with an optional Undo. */
type Toast = { id: number; message: string; undo?: () => void }

const SHOW_MS = 6000
let current: Toast | null = null
let timer = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

/** `ms` is for news nobody was waiting for, which takes longer to notice than the answer to a tap. */
export function showToast(message: string, undo?: () => void, ms = SHOW_MS) {
  clearTimeout(timer)
  current = { id: Date.now(), message, undo }
  emit()
  timer = window.setTimeout(hideToast, ms)
}

/** Who was just clocked out, in words. A shift that ended the minute it began was dropped, and says so. */
export function clockedOutText(f: Fmt, { closed, dropped }: ClockedOut) {
  const n = closed.length + dropped.length
  if (n > 1) return f.t('toast.clockedOutAll', { n })
  const [e] = [...closed, ...dropped]
  const name = getState().employees.find((x) => x.id === e.empId)?.name ?? ''
  return closed.length ? f.t('toast.clockedOut', { name, h: f.hm(entryMinutes(e)) }) : f.t('toast.clockOutDropped', { name })
}

export function hideToast() {
  clearTimeout(timer)
  current = null
  emit()
}

/**
 * An open sheet is a modal dialog: everything outside it is inert, even if painted above it.
 * So while a sheet is open the toast renders inside it, pinned to its bottom; otherwise it is a bar
 * right on top of the tab bar, which comes after it in App. It moves when a sheet closes or goes away.
 */
export function ToastHost() {
  const toast = useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => current)
  const { t } = useFmt()
  const [, rerender] = useState(0)
  useEffect(() => {
    const onClose = () => rerender((n) => n + 1)
    document.addEventListener('close', onClose, true) // dialog close events don't bubble
    // a sheet can also leave without closing, when the screen it belongs to goes (deleting the
    // person whose sheet it was): sheets live at the end of <body>, so watch them come and go
    const watch = new MutationObserver(onClose)
    watch.observe(document.body, { childList: true })
    return () => {
      document.removeEventListener('close', onClose, true)
      watch.disconnect()
    }
  }, [])

  if (!toast) return null
  // direct children only: closed sheets nested inside an open one (its pickers) must not match
  const sheet = [...document.querySelectorAll('dialog[open] > .sheet-body')].at(-1)
  const host = (
    <div className={`toast-host${sheet ? ' in-sheet' : ''}`} role="status" aria-live="polite">
      <div className="toast" key={toast.id}>
        <span>{toast.message}</span>
        {toast.undo && (
          <button type="button" className="toast-undo" onClick={() => { toast.undo!(); hideToast() }}>
            {t('common.undo')}
          </button>
        )}
      </div>
    </div>
  )
  return sheet ? createPortal(host, sheet) : <div className="toast-slot">{host}</div>
}
