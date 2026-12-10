import { useEffect, useRef, useState, type RefObject } from 'react'
import { ClockIcon } from '@phosphor-icons/react'
import { useFmt } from './i18n'
import { nowHM, useStore } from './store'
import { Sheet } from './ui'

const ITEM = 44 // px per wheel row; the wheel shows 5 rows with the chosen one in the middle
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * A scroll-snapping column of choices. Scrolling or tapping a row picks it. `readRef` gives the row
 * it shows right now, for a Done tapped while the wheel is still coming to rest.
 */
export function Wheel({ items, value, onChange, label, readRef }: {
  items: string[]
  value: number
  onChange: (n: number) => void
  label: string
  readRef: RefObject<(() => number) | null>
}) {
  const ref = useRef<HTMLDivElement>(null)
  const settle = useRef(0)
  const aim = useRef<number | null>(null) // where the wheel is being moved to (Now), not by a finger
  const count = items.length
  const row = () => Math.min(count - 1, Math.max(0, Math.round((ref.current?.scrollTop ?? value * ITEM) / ITEM)))
  useEffect(() => () => clearTimeout(settle.current), []) // the sheet closed mid-settle

  // land on the value when the sheet opens, and follow changes made elsewhere (Now)
  useEffect(() => {
    const el = ref.current!
    const id = requestAnimationFrame(() => {
      if (row() === value) return
      aim.current = value
      el.scrollTo({ top: value * ITEM, behavior: el.scrollTop ? 'smooth' : 'instant' })
    })
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the value changes, never mid-swipe
  }, [value])

  useEffect(() => {
    readRef.current = () => {
      if (aim.current != null) return aim.current
      // still settling after a swipe: what it shows is what was picked
      clearTimeout(settle.current)
      return row()
    }
  })

  const onScroll = () => {
    clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      const i = row()
      if (aim.current === i) aim.current = null
      if (aim.current == null && i !== value) onChange(i)
    }, 90)
  }

  return (
    <div className="wheel" ref={ref} onScroll={onScroll} role="listbox" aria-label={label} data-no-drag>
      <div className="wheel-spacer" />
      {items.map((item, i) => (
        <button key={i} type="button" role="option" aria-selected={i === value} className="wheel-item num" onClick={() => onChange(i)}>
          {item}
        </button>
      ))}
      <div className="wheel-spacer" />
    </div>
  )
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => pad(i))
const HOURS_12 = ['12', ...Array.from({ length: 11 }, (_, i) => String(i + 1))] // row i is hour i (row 0: 12)
const MINUTES = Array.from({ length: 60 }, (_, i) => pad(i))

/**
 * Time input as a field-like button opening a bottom sheet with hour and minute wheels, plus an
 * AM/PM wheel on a 12-hour clock. The value is "HH:MM" (24-hour) either way.
 */
export function TimeField({ value, onChange, title, clearable = false, suggest, placeholder = '--:--' }: {
  value: string
  onChange: (hm: string) => void
  title: string
  clearable?: boolean
  /** where the wheels open while the field is empty (otherwise: now) */
  suggest?: string
  /** what the field says while empty */
  placeholder?: string
}) {
  const f = useFmt()
  const { t } = f
  const twelve = useStore().settings.clock === 12
  const [open, setOpen] = useState(false)
  const [h, setH] = useState(0)
  const [m, setM] = useState(0)
  const readH = useRef<(() => number) | null>(null)
  const readM = useRef<(() => number) | null>(null)
  const readHalf = useRef<(() => number) | null>(null)

  const start = () => {
    const [hh, mm] = (value || suggest || nowHM()).split(':').map(Number)
    setH(hh)
    setM(mm)
    setOpen(true)
  }
  const now = () => {
    const [hh, mm] = nowHM().split(':').map(Number)
    setH(hh)
    setM(mm)
  }
  const half = <Wheel items={[f.am, f.pm]} value={h >= 12 ? 1 : 0} onChange={(i) => setH((x) => (x % 12) + 12 * i)} label={`${f.am}/${f.pm}`} readRef={readHalf} />
  const picked = () => {
    const hour = twelve ? (readH.current?.() ?? h % 12) + 12 * (readHalf.current?.() ?? Math.floor(h / 12)) : (readH.current?.() ?? h)
    return `${pad(hour)}:${pad(readM.current?.() ?? m)}`
  }
  const commit = (v: string) => {
    onChange(v)
    setOpen(false)
  }

  return (
    <>
      <button type="button" className="picker time-field" aria-haspopup="dialog" onClick={start}>
        <span className={`num${value ? '' : ' muted'}`} dir={f.dir}>{value ? f.time(value) : placeholder}</span>
        <ClockIcon size={18} aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="time-sheet">
          <p className="time-readout num" dir={f.dir} aria-live="polite">{f.time(`${pad(h)}:${pad(m)}`)}</p>
          {/* hours and minutes stay in clock order; AM/PM sits where the readout shows it, before them in Arabic */}
          <div className={`wheels ltr${twelve ? ' is-12' : ''}${f.dir === 'rtl' ? ' half-first' : ''}`}>
            {twelve && f.dir === 'rtl' && half}
            {twelve
              ? <Wheel items={HOURS_12} value={h % 12} onChange={(i) => setH((x) => i + (x >= 12 ? 12 : 0))} label={t('time.hours')} readRef={readH} />
              : <Wheel items={HOURS_24} value={h} onChange={setH} label={t('time.hours')} readRef={readH} />}
            <span className="wheels-colon" aria-hidden>:</span>
            <Wheel items={MINUTES} value={m} onChange={setM} label={t('time.minutes')} readRef={readM} />
            {twelve && f.dir === 'ltr' && half}
          </div>
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={now}>{t('time.now')}</button>
            {clearable && value && <button type="button" className="btn btn-ghost" onClick={() => commit('')}>{t('common.clear')}</button>}
            <span className="spacer" />
            <button type="button" className="btn btn-primary" onClick={() => commit(picked())}>{t('common.done')}</button>
          </div>
        </div>
      </Sheet>
    </>
  )
}
