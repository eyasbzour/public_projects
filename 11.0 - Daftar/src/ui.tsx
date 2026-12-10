import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import { useFmt } from './i18n'
import { isoDate, useStore } from './store'
import type { Period } from './export'
import { installUpdate, type UpdateState } from './update'

/* Android back button: open sheets register a closer here; App pops the newest first. */
export const backStack: (() => void)[] = []

const DRAWER_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)' // iOS-like drawer curve
const OPEN_MS = 500
const CLOSE_MS = 280

/** Moves the sheet and fades its backdrop with it (the backdrop reads --fade). */
function place(d: HTMLDialogElement, y: string, fade: number, ms = 0) {
  d.style.transition = ms ? `transform ${ms}ms ${DRAWER_EASE}` : 'none'
  d.style.setProperty('--fade-ms', `${ms}ms`)
  d.style.transform = `translateY(${y})`
  d.style.setProperty('--fade', String(fade))
}

/**
 * Bottom sheet on a native <dialog>. Closes with its X, the backdrop, Esc, Android back, or by
 * dragging down: from the grab bar at any time, from anywhere once its content is scrolled to the
 * top. `toolbar` stays pinned under the title (a picker's search box).
 */
export function Sheet({ open, onClose, title, toolbar, children }: {
  open: boolean
  onClose: () => void
  title: string
  toolbar?: ReactNode
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const closeRef = useRef(onClose)
  const [closing, setClosing] = useState(false)
  const { t } = useFmt()
  useEffect(() => { closeRef.current = onClose }, [onClose])

  // open and close, animated
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) {
      d.showModal()
      place(d, '100%', 0)
      void d.offsetHeight // commit the start position so the slide-in transitions
      place(d, '0px', 1, OPEN_MS)
      // showModal focuses the first focusable element, the close button, where a stray Space
      // would close the sheet. Focus the marked field instead, or the sheet itself. A phone held
      // sideways has too little height for a keyboard that opens by itself, so there the field
      // waits for a tap.
      const field = d.querySelector<HTMLElement>('[data-autofocus]')
      const target = field && window.innerHeight >= 480 ? field : d.querySelector<HTMLElement>('.sheet-body')
      target?.focus({ preventScroll: true })
    } else if (open && d.open) {
      place(d, '0px', 1, OPEN_MS) // reopened while it was still sliding out
      setClosing(false)
    }
    if (!open && d.open) {
      setClosing(true)
      place(d, '100%', 0, CLOSE_MS)
      const id = setTimeout(() => {
        d.close()
        d.removeAttribute('style')
        setClosing(false)
      }, CLOSE_MS)
      return () => clearTimeout(id)
    }
  }, [open])

  // Android back closes the newest sheet first
  useEffect(() => {
    if (!open) return
    const close = () => closeRef.current()
    backStack.push(close)
    return () => {
      const i = backStack.indexOf(close)
      if (i >= 0) backStack.splice(i, 1)
    }
  }, [open])

  // drag down to close (touch)
  useEffect(() => {
    const d = ref.current!
    let phase: 'idle' | 'maybe' | 'drag' = 'idle'
    let fromGrab = false, startY = 0, lastY = 0, lastT = 0, dy = 0, velocity = 0

    const onStart = (e: TouchEvent) => {
      if (e.touches.length > 1 || !d.open) return
      const target = e.target as Element
      if (target.closest('dialog') !== d) return // a sheet opened from inside this one
      if (target.closest('[data-no-drag]')) return // e.g. a time wheel, which scrolls itself
      fromGrab = !!target.closest('.sheet-grab')
      if (!fromGrab && d.scrollTop > 0) return // content is scrolled: let it scroll
      phase = 'maybe'
      startY = lastY = e.touches[0].clientY
      lastT = performance.now()
      dy = velocity = 0
    }
    const onMove = (e: TouchEvent) => {
      if (phase === 'idle') return
      const y = e.touches[0].clientY
      dy = y - startY
      if (phase === 'maybe') {
        // the grab bar drags both ways (upwards with resistance); content only downwards from its top
        if ((dy > 6 && (fromGrab || d.scrollTop <= 0)) || (dy < -6 && fromGrab)) phase = 'drag'
        else if (dy < -6 && !fromGrab) { phase = 'idle'; return } // scrolling the content up
        else return
      }
      e.preventDefault()
      const now = performance.now()
      velocity = (y - lastY) / Math.max(1, now - lastT)
      lastY = y
      lastT = now
      // follow the finger downwards; upwards meets growing resistance
      const shown = dy >= 0 ? dy : -Math.sqrt(-dy) * 3
      place(d, `${shown}px`, Math.max(0, 1 - shown / d.offsetHeight))
    }
    const onEnd = () => {
      if (phase !== 'drag') { phase = 'idle'; return }
      phase = 'idle'
      if (dy > d.offsetHeight * 0.35 || (velocity > 0.5 && dy > 24)) closeRef.current()
      else place(d, '0px', 1, OPEN_MS)
    }
    d.addEventListener('touchstart', onStart, { passive: true })
    d.addEventListener('touchmove', onMove, { passive: false })
    d.addEventListener('touchend', onEnd)
    d.addEventListener('touchcancel', onEnd)
    return () => {
      d.removeEventListener('touchstart', onStart)
      d.removeEventListener('touchmove', onMove)
      d.removeEventListener('touchend', onEnd)
      d.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="sheet"
      onCancel={(e) => {
        // React passes a nested sheet's cancel up the component tree: only handle our own
        if (e.target !== ref.current) return
        e.preventDefault()
        closeRef.current()
      }}
      onClick={(e) => e.target === ref.current && closeRef.current()}
    >
      <div className="sheet-body" tabIndex={-1}>
        <div className="sheet-grab">
          <div className="sheet-handle" aria-hidden />
          <header className="sheet-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={() => closeRef.current()} aria-label={t('common.close')}><XIcon size={20} /></button>
          </header>
          {(open || closing) && toolbar}
        </div>
        {(open || closing) && children}
      </div>
    </dialog>
  )
}

/**
 * A yes/no question in a sheet. The phone's WebView does not show the browser's own confirm()
 * window, so anything that must ask before it acts asks here.
 */
export function ConfirmSheet({ open, title, message, confirmLabel, onConfirm, onClose }: {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useFmt()
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="stack">
        <p>{message}</p>
        <div className="actions">
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-primary" onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</button>
        </div>
      </div>
    </Sheet>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function Segmented<V extends string>({ value, options, onChange, label }: { value: V; options: [V, string][]; onChange: (v: V) => void; label?: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  )
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {hint && <p className="empty-hint">{hint}</p>}
      {action}
    </div>
  )
}

type Preset = 'week' | 'month' | 'lastMonth' | 'custom'

function presetRange(p: Exclude<Preset, 'custom'>, weekStart: number): Period {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth()
  if (p === 'month') return { from: isoDate(new Date(y, m, 1)), to: isoDate(new Date(y, m + 1, 0)) }
  if (p === 'lastMonth') return { from: isoDate(new Date(y, m - 1, 1)), to: isoDate(new Date(y, m, 0)) }
  const back = (now.getDay() - weekStart + 7) % 7
  const start = new Date(y, m, now.getDate() - back)
  return { from: isoDate(start), to: isoDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)) }
}

export function usePeriod() {
  const { weekStart } = useStore().settings
  const [preset, setPreset] = useState<Preset>('month')
  const [custom, setCustom] = useState<Period>(() => presetRange('month', weekStart))
  const period = preset === 'custom' ? custom : presetRange(preset, weekStart)
  return { period, preset, setPreset, custom, setCustom }
}

export function PeriodPicker({ state }: { state: ReturnType<typeof usePeriod> }) {
  const { t } = useFmt()
  const { preset, setPreset, period, setCustom } = state
  return (
    <div className="period">
      <Segmented
        label={t('x.period')}
        value={preset}
        onChange={(v) => { if (v === 'custom') setCustom(period); setPreset(v) }}
        options={[['week', t('period.week')], ['month', t('period.month')], ['lastMonth', t('period.lastMonth')], ['custom', t('period.custom')]]}
      />
      {preset === 'custom' && (
        <div className="row-2">
          <Field label={t('period.from')}>
            <input type="date" value={period.from} max={period.to} onChange={(e) => e.target.value && setCustom({ ...period, from: e.target.value })} />
          </Field>
          <Field label={t('period.to')}>
            <input type="date" value={period.to} min={period.from} onChange={(e) => e.target.value && setCustom({ ...period, to: e.target.value })} />
          </Field>
        </div>
      )}
    </div>
  )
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

/** Update button for an available release; turns into a progress readout while downloading. */
export function UpdateAction({ state }: { state: UpdateState }) {
  const { t } = useFmt()
  if (state.status === 'downloading') {
    const pct = Math.round(state.progress * 100)
    return (
      <span className="upd-progress num" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        {t('upd.downloading', { p: pct })}
      </span>
    )
  }
  if (state.status !== 'available') return null
  return <button className="btn btn-primary btn-small" onClick={() => void installUpdate()}>{t('upd.install')}</button>
}

export function updateError(state: UpdateState, t: ReturnType<typeof useFmt>['t']) {
  if (state.status !== 'available' || !state.error) return null
  return state.error === 'download' ? t('upd.downloadFailed') : t('upd.installFailed')
}

/** Search box with its icon and one clear button (the browser's own clear button is hidden in CSS). */
export function SearchField({ value, onChange, placeholder, autoFocus }: {
  value: string
  onChange: (q: string) => void
  placeholder: string
  autoFocus?: boolean
}) {
  const { t } = useFmt()
  return (
    <div className="search">
      <MagnifyingGlassIcon size={18} aria-hidden />
      <input
        type="search"
        enterKeyHint="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        data-autofocus={autoFocus ? '' : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="search-clear" aria-label={t('common.clear')} onClick={() => onChange('')}>
          <XIcon size={16} weight="bold" />
        </button>
      )}
    </div>
  )
}
