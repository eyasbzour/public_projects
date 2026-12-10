import { useState } from 'react'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useFmt } from '../i18n'
import { entryMinutes, summarize } from '../pay'
import { isoDate, useStore } from '../store'
import { EmployeePicker } from '../EmployeePicker'
import { useNow } from '../ui'
import { DaySheet } from './Day'

export function Calendar() {
  const { employees, entries, settings, paid } = useStore()
  useNow(60_000) // shifts on the clock keep counting
  const f = useFmt()
  const { t } = f
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [filter, setFilter] = useState('')
  const [day, setDay] = useState<string | null>(null)

  const y = month.getFullYear(), m = month.getMonth()
  const from = isoDate(new Date(y, m, 1))
  const to = isoDate(new Date(y, m + 1, 0))
  const daysInMonth = new Date(y, m + 1, 0).getDate()
  const lead = (month.getDay() - settings.weekStart + 7) % 7
  const today = isoDate(new Date())
  const cap = settings.dayHours * 60

  // minutes per (employee, day) so overtime is judged per person, not per day total
  const perEmpDay = new Map<string, number>()
  for (const e of entries) {
    if (e.date < from || e.date > to || (filter && e.empId !== filter)) continue
    const k = `${e.empId}|${e.date}`
    perEmpDay.set(k, (perEmpDay.get(k) ?? 0) + entryMinutes(e))
  }
  const byDay = new Map<string, { minutes: number; ot: boolean }>()
  for (const [k, mins] of perEmpDay) {
    const d = k.split('|')[1]
    const cur = byDay.get(d) ?? { minutes: 0, ot: false }
    byDay.set(d, { minutes: cur.minutes + mins, ot: cur.ot || mins > cap })
  }

  const scope = filter ? employees.filter((e) => e.id === filter) : employees
  const totals = scope.map((e) => summarize(e, entries, settings, from, to, Date.now(), paid))
  // days already marked as paid come off what is still owed here too
  const sum = (k: 'minutes' | 'overtime' | 'pay' | 'paid' | 'remaining') => totals.reduce((n, r) => n + r[k], 0)

  const weekday = new Intl.DateTimeFormat(f.locale, { weekday: 'short' })
  const heads = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2026, 0, 4 + ((settings.weekStart + i) % 7)))) // 4 Jan 2026 is a Sunday
  const title = new Intl.DateTimeFormat(f.locale, { month: 'long', year: 'numeric' }).format(month)

  return (
    <>
      <header className="top">
        <h1>{title}</h1>
        <div className="top-actions">
          <button className="icon-btn" aria-label={t('common.prev')} onClick={() => setMonth(new Date(y, m - 1, 1))}><CaretLeftIcon size={20} className="flip" /></button>
          <button className="icon-btn" aria-label={t('common.next')} onClick={() => setMonth(new Date(y, m + 1, 1))}><CaretRightIcon size={20} className="flip" /></button>
        </div>
      </header>

      {employees.length > 0 && (
        <EmployeePicker value={filter} onChange={setFilter} people={employees} allowAll title={t('entry.employee')} className="picker-filter" />
      )}

      <div className="cal" role="grid">
        {heads.map((h, i) => <div key={i} className="cal-head">{h}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const iso = isoDate(new Date(y, m, i + 1))
          const info = byDay.get(iso)
          const cls = ['cal-day', info && 'has-time', info?.ot && 'has-ot', iso === today && 'is-today', iso > today && 'is-future'].filter(Boolean).join(' ')
          return (
            <button key={iso} className={cls} onClick={() => setDay(iso)} aria-label={info ? `${f.date(iso)}, ${f.hm(info.minutes)}${info.ot ? `, ${t('sum.overtime')}` : ''}` : f.date(iso)}>
              <span className="cal-num">{i + 1}</span>
              <span className="cal-hours num">{info ? f.hmCompact(info.minutes) : ''}</span>
            </button>
          )
        })}
      </div>

      <dl className="ledger ledger-4">
        <div><dt>{t('sum.hours')}</dt><dd className="num">{f.hm(sum('minutes'))}</dd></div>
        <div><dt>{t('sum.overtime')}</dt><dd className="num">{f.hm(sum('overtime'))}</dd></div>
        <div><dt>{t('sum.paid')}</dt><dd className="num">{f.money(sum('paid'))}</dd></div>
        <div className="ledger-pay"><dt>{t('sum.remaining')}</dt><dd className="num">{f.money(sum('remaining'))}</dd></div>
      </dl>

      <DaySheet date={day} empId={filter || undefined} onClose={() => setDay(null)} />
    </>
  )
}
