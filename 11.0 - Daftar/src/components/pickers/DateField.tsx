import { useRef, useState } from 'react'
import { CalendarBlankIcon } from '@phosphor-icons/react'
import { useFmt } from '../../lib/i18n'
import { isoDate, parseDate } from '../../lib/dates'
import { NoteLine, Wheel, type PickNote } from './TimeField'
import { Sheet } from '../Sheet'
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1))
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate()

/**
 * A date as a field-like button opening a sheet with day, month and year wheels: the same as
 * the time picker, so it looks and works the same in the app and in any browser (Safari draws
 * its own date input its own way).
 */
export function DateField({ value, onChange, title, note }: {
  value: string
  onChange: (iso: string) => void
  title: string
  /** says something about the date on the wheels as they turn */
  note?: (iso: string) => PickNote | undefined
}) {
  const f = useFmt()
  const { t } = f
  const [open, setOpen] = useState(false)
  const [d, setD] = useState(0) // day of month, from 0
  const [m, setM] = useState(0)
  const [y, setY] = useState(0) // index into years
  const readD = useRef<(() => number) | null>(null)
  const readM = useRef<(() => number) | null>(null)
  const readY = useRef<(() => number) | null>(null)

  const [thisYear] = useState(() => new Date().getFullYear())
  const first = Math.min(thisYear - 5, parseDate(value).getFullYear())
  const years = Array.from({ length: thisYear + 1 - first + 1 }, (_, i) => String(first + i))
  const monthName = new Intl.DateTimeFormat(f.locale, { month: 'long' })
  const months = Array.from({ length: 12 }, (_, i) => monthName.format(new Date(2026, i, 1)))

  const start = () => {
    const date = parseDate(value)
    setD(date.getDate() - 1)
    setM(date.getMonth())
    setY(date.getFullYear() - first)
    setOpen(true)
  }
  // the 31st of a short month becomes its last day
  const build = (dd: number, mm: number, yy: number) => isoDate(new Date(first + yy, mm, Math.min(dd + 1, daysIn(first + yy, mm))))
  const shown = build(d, m, y)
  const done = () => {
    onChange(build(readD.current?.() ?? d, readM.current?.() ?? m, readY.current?.() ?? y))
    setOpen(false)
  }
  const today = () => {
    const now = new Date()
    setD(now.getDate() - 1)
    setM(now.getMonth())
    setY(now.getFullYear() - first)
  }

  return (
    <>
      <button type="button" className="picker time-field" aria-haspopup="dialog" onClick={start}>
        <span>{f.date(value)}</span>
        <CalendarBlankIcon size={18} aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="time-sheet">
          <p className="time-readout date-readout" aria-live="polite">{f.date(shown)}</p>
          {note && <NoteLine note={note(shown)} />}
          {/* in reading order: day, month, year (from the right in Arabic) */}
          <div className="wheels date-wheels" dir={f.dir}>
            <Wheel items={DAYS} value={d} onChange={setD} label={t('date.day')} readRef={readD} />
            <Wheel items={months} value={m} onChange={setM} label={t('date.month')} readRef={readM} />
            <Wheel items={years} value={y} onChange={setY} label={t('date.year')} readRef={readY} />
          </div>
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={today}>{t('nav.today')}</button>
            <span className="spacer" />
            <button type="button" className="btn btn-primary" onClick={done}>{t('common.done')}</button>
          </div>
        </div>
      </Sheet>
    </>
  )
}
