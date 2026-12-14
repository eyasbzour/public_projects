import { useState } from 'react'
import { CaretDownIcon, CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useFmt } from '../../lib/i18n'
import { entryMinutes } from '../../lib/pay'
import { useStore } from '../../lib/store'
import { Sheet } from '../Sheet'

/**
 * The calendar's title as a button: it opens a year of months to jump to, each with the hours
 * logged in it (by `empId` alone when given), so a month with work in it is easy to spot.
 */
export function MonthPicker({ value, onChange, empId }: { value: Date; onChange: (month: Date) => void; empId?: string }) {
  const { entries } = useStore()
  const f = useFmt()
  const { t } = f
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(value.getFullYear())
  const [moved, setMoved] = useState<'next' | 'prev' | null>(null)
  const now = new Date()
  const monthName = new Intl.DateTimeFormat(f.locale, { month: 'long' })
  const turn = (step: 1 | -1) => {
    setYear(year + step)
    setMoved(step > 0 ? 'next' : 'prev')
  }
  const minutes = Array<number>(12).fill(0)
  if (open) for (const e of entries) if (e.date.startsWith(`${year}-`) && (!empId || e.empId === empId)) minutes[+e.date.slice(5, 7) - 1] += entryMinutes(e)

  return (
    <>
      <h1>
        <button type="button" className="cal-title" aria-haspopup="dialog" onClick={() => { setYear(value.getFullYear()); setMoved(null); setOpen(true) }}>
          <span>{monthName.format(value)}</span>{' '}
          <span className="cal-title-year num">{value.getFullYear()}<CaretDownIcon size={14} weight="bold" aria-hidden /></span>
        </button>
      </h1>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('cal.pickMonth')}>
        <div className="days-pick-head">
          <span className="months-year num" aria-live="polite">{year}</span>
          <button type="button" className="icon-btn" aria-label={t('cal.prevYear')} onClick={() => turn(-1)}><CaretLeftIcon size={20} className="flip" /></button>
          <button type="button" className="icon-btn" aria-label={t('cal.nextYear')} onClick={() => turn(1)}><CaretRightIcon size={20} className="flip" /></button>
        </div>
        <div className={`months${moved ? ` from-${moved}` : ''}`} key={year}>
          {minutes.map((mins, m) => {
            const ahead = (year - now.getFullYear()) * 12 + m - now.getMonth() // months from this one
            const cls = ['month', mins > 0 && 'has-time', ahead === 0 && 'is-today', ahead > 0 && 'is-future'].filter(Boolean).join(' ')
            const name = monthName.format(new Date(year, m, 1))
            return (
              <button
                key={m} type="button" className={cls} aria-label={mins > 0 ? `${name}, ${f.hm(mins)}` : name}
                aria-pressed={year === value.getFullYear() && m === value.getMonth()}
                onClick={() => { onChange(new Date(year, m, 1)); setOpen(false) }}
              >
                <span>{name}</span>
                <span className="month-hours num">{mins > 0 ? f.hmCompact(mins) : ''}</span>
              </button>
            )
          })}
        </div>
      </Sheet>
    </>
  )
}
