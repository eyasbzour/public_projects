import { useEffect, useRef, useState } from 'react'
import { ClockIcon } from '@phosphor-icons/react'
import { useFmt } from './i18n'
import { nowHM } from './store'
import { Sheet } from './ui'

const ITEM = 44 // px per wheel row; the wheel shows 5 rows with the chosen one in the middle
const pad = (n: number) => String(n).padStart(2, '0')

/** A scroll-snapping column of numbers. Scrolling or tapping a row picks it. */
function Wheel({ count, value, onChange, label }: { count: number; value: number; onChange: (n: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const settle = useRef(0)

  // land on the value when the sheet opens, and follow changes made elsewhere (Now)
  useEffect(() => {
    const el = ref.current!
    const id = requestAnimationFrame(() => {
      if (Math.round(el.scrollTop / ITEM) !== value) el.scrollTo({ top: value * ITEM, behavior: el.scrollTop ? 'smooth' : 'instant' })
    })
    return () => cancelAnimationFrame(id)
  }, [value])

  const onScroll = () => {
    clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      const i = Math.min(count - 1, Math.max(0, Math.round(ref.current!.scrollTop / ITEM)))
      if (i !== value) onChange(i)
    }, 90)
  }

  return (
    <div className="wheel" ref={ref} onScroll={onScroll} role="listbox" aria-label={label} data-no-drag>
      <div className="wheel-spacer" />
      {Array.from({ length: count }, (_, i) => (
        <button key={i} type="button" role="option" aria-selected={i === value} className="wheel-item num" onClick={() => onChange(i)}>
          {pad(i)}
        </button>
      ))}
      <div className="wheel-spacer" />
    </div>
  )
}

/** Time input as a field-like button opening a bottom sheet with hour and minute wheels. */
export function TimeField({ value, onChange, title, clearable = false }: {
  value: string
  onChange: (hm: string) => void
  title: string
  clearable?: boolean
}) {
  const { t } = useFmt()
  const [open, setOpen] = useState(false)
  const [h, setH] = useState(0)
  const [m, setM] = useState(0)

  const start = () => {
    const [hh, mm] = (value || nowHM()).split(':').map(Number)
    setH(hh)
    setM(mm)
    setOpen(true)
  }
  const now = () => {
    const [hh, mm] = nowHM().split(':').map(Number)
    setH(hh)
    setM(mm)
  }
  const commit = (v: string) => {
    onChange(v)
    setOpen(false)
  }

  return (
    <>
      <button type="button" className="picker time-field" aria-haspopup="dialog" onClick={start}>
        <span className={`num ltr${value ? '' : ' muted'}`}>{value || '--:--'}</span>
        <ClockIcon size={18} aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="time-sheet">
          <p className="time-readout num ltr" aria-live="polite">{pad(h)}:{pad(m)}</p>
          <div className="wheels ltr">
            <Wheel count={24} value={h} onChange={setH} label={t('time.hours')} />
            <span className="wheels-colon" aria-hidden>:</span>
            <Wheel count={60} value={m} onChange={setM} label={t('time.minutes')} />
          </div>
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={now}>{t('time.now')}</button>
            {clearable && value && <button type="button" className="btn btn-ghost" onClick={() => commit('')}>{t('common.clear')}</button>}
            <span className="spacer" />
            <button type="button" className="btn btn-primary" onClick={() => commit(`${pad(h)}:${pad(m)}`)}>{t('common.done')}</button>
          </div>
        </div>
      </Sheet>
    </>
  )
}
