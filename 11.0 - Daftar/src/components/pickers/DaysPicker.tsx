import { useState } from 'react'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useFmt } from '../../lib/i18n'
import { isoDate, parseDate } from '../../lib/dates'
import { useStore } from '../../lib/store'

/**
 * A month of days to tap on and off, for logging the same time on several days at once.
 * `blocked` days (already logged) and days after `max` can't be picked. `max` (today, from the
 * one caller) is ringed like today on the calendar.
 */
export function DaysPicker({ value, onChange, blocked, max }: { value: string[]; onChange: (days: string[]) => void; blocked: Set<string>; max: string }) {
  const { settings } = useStore()
  const f = useFmt()
  const { t } = f
  const first = parseDate(value[0] ?? max)
  const [month, setMonth] = useState(new Date(first.getFullYear(), first.getMonth(), 1))
  const y = month.getFullYear(), m = month.getMonth()
  const lead = (month.getDay() - settings.weekStart + 7) % 7
  const weekday = new Intl.DateTimeFormat(f.locale, { weekday: 'narrow' })
  const heads = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2026, 0, 4 + ((settings.weekStart + i) % 7)))) // 4 Jan 2026 is a Sunday
  const atMax = isoDate(new Date(y, m + 1, 1)) > max
  const toggle = (iso: string) => onChange(value.includes(iso) ? value.filter((d) => d !== iso) : [...value, iso].sort())

  return (
    <div className="days-pick">
      <div className="days-pick-head">
        <span>{new Intl.DateTimeFormat(f.locale, { month: 'long', year: 'numeric' }).format(month)}</span>
        <button type="button" className="icon-btn" aria-label={t('common.prev')} onClick={() => setMonth(new Date(y, m - 1, 1))}><CaretLeftIcon size={18} className="flip" /></button>
        <button type="button" className="icon-btn" aria-label={t('common.next')} disabled={atMax} onClick={() => setMonth(new Date(y, m + 1, 1))}><CaretRightIcon size={18} className="flip" /></button>
      </div>
      <div className="days-pick-grid">
        {heads.map((h, i) => <span key={i} className="cal-head" aria-hidden>{h}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
          const iso = isoDate(new Date(y, m, i + 1))
          const logged = blocked.has(iso)
          return (
            <button
              key={iso} type="button" className={`pick-day num${logged ? ' is-logged' : ''}${iso === max ? ' is-today' : ''}`}
              aria-pressed={value.includes(iso)} disabled={logged || iso > max}
              aria-label={`${f.date(iso)}${logged ? `, ${t('pick.logged')}` : ''}`}
              onClick={() => toggle(iso)}
            >{i + 1}</button>
          )
        })}
      </div>
    </div>
  )
}
