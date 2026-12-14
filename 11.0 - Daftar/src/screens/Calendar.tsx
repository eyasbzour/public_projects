import { useRef, useState } from 'react'
import { CaretLeftIcon, CaretRightIcon, CheckIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { entryMinutes, summarize } from '../lib/pay'
import { isoDate } from '../lib/dates'
import { setGuide, useGuide } from '../lib/guide'
import { useStore } from '../lib/store'
import { PencilRing } from '../components/Guide'
import { EmployeePicker } from '../components/pickers/EmployeePicker'
import { MonthPicker } from '../components/pickers/MonthPicker'
import { useNow } from '../components/hooks'
import { DaySheet } from './Day'

export function Calendar() {
  const { employees, entries, settings, paid } = useStore()
  const now = useNow(60_000) // shifts on the clock keep counting
  const f = useFmt()
  const { t } = f
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [filter, setFilter] = useState('')
  const [day, setDay] = useState<string | null>(null)
  const guide = useGuide()
  // which way the last month change went, so the new month slides in from that side
  const [moved, setMoved] = useState<'next' | 'prev' | null>(null)
  const show = (to: Date) => {
    setMoved(to > month ? 'next' : 'prev')
    setMonth(to)
  }
  const go = (step: 1 | -1) => show(new Date(month.getFullYear(), month.getMonth() + step, 1))
  const thisMonth = now
  const isThisMonth = month.getFullYear() === thisMonth.getFullYear() && month.getMonth() === thisMonth.getMonth()

  // a sideways swipe on the grid turns the month, as on a phone's own calendar; the month that
  // comes next is the one the page reads towards (to the left in English, the right in Arabic)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current
    touch.current = null
    if (!start) return
    const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    const towardsNext = f.dir === 'rtl' ? dx > 0 : dx < 0
    go(towardsNext ? 1 : -1)
  }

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
  // a day counts as paid once everyone who worked it is marked paid for it
  const paidDays = new Set(paid.map((p) => `${p.empId}|${p.date}`))
  const byDay = new Map<string, { minutes: number; ot: boolean; paid: boolean }>()
  for (const [k, mins] of perEmpDay) {
    const d = k.split('|')[1]
    const cur = byDay.get(d) ?? { minutes: 0, ot: false, paid: true }
    byDay.set(d, { minutes: cur.minutes + mins, ot: cur.ot || mins > cap, paid: cur.paid && paidDays.has(k) })
  }
  const shown = [...byDay.values()]

  const scope = filter ? employees.filter((e) => e.id === filter) : employees
  const totals = scope.map((e) => summarize(e, entries, settings, from, to, paid))
  // days already marked as paid come off what is still owed here too
  const sum = (k: 'minutes' | 'overtime' | 'pay' | 'paid' | 'remaining') => totals.reduce((n, r) => n + r[k], 0)

  const weekday = new Intl.DateTimeFormat(f.locale, { weekday: 'short' })
  const heads = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2026, 0, 4 + ((settings.weekStart + i) % 7)))) // 4 Jan 2026 is a Sunday

  return (
    <>
      <header className="top">
        <MonthPicker value={month} onChange={show} empId={filter || undefined} />
        <div className="top-actions">
          {/* away from this month: one tap back to it */}
          {!isThisMonth && (
            <button className="btn btn-secondary btn-small" onClick={() => show(new Date(thisMonth.getFullYear(), thisMonth.getMonth(), 1))}>
              {t('nav.today')}
            </button>
          )}
          <button className="icon-btn" aria-label={t('common.prev')} onClick={() => go(-1)}><CaretLeftIcon size={20} className="flip" /></button>
          <button className="icon-btn" aria-label={t('common.next')} onClick={() => go(1)}><CaretRightIcon size={20} className="flip" /></button>
        </div>
      </header>

      {employees.length > 0 && (
        <EmployeePicker value={filter} onChange={setFilter} people={employees} allowAll title={t('entry.employee')} className="picker-filter" />
      )}

      <div className={`cal${moved ? ` from-${moved}` : ''}`} key={from} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {heads.map((h, i) => <div key={i} className="cal-head">{h}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const iso = isoDate(new Date(y, m, i + 1))
          const info = byDay.get(iso)
          const cls = ['cal-day', info && 'has-time', info?.ot && 'has-ot', iso === today && 'is-today', iso > today && 'is-future'].filter(Boolean).join(' ')
          const label = [f.date(iso), info && f.hm(info.minutes), info?.ot && t('sum.overtime'), info?.paid && t('sum.paid')].filter(Boolean).join(', ')
          return (
            <button key={iso} className={cls} onClick={() => { setDay(iso); if (guide === 'calendar') setGuide('days') }} aria-label={label}>
              {info?.paid && <CheckIcon className="cal-paid" size={12} weight="bold" aria-hidden />}
              <span className="cal-num">{i + 1}</span>
              <span className="cal-hours num">{info ? f.hmCompact(info.minutes) : ''}</span>
              {guide === 'calendar' && iso === today && <PencilRing pad={2} />}
            </button>
          )
        })}
      </div>

      {/* what the marks mean, for the marks this month has */}
      {shown.some((d) => d.ot || d.paid) && (
        <div className="cal-legend">
          {shown.some((d) => d.ot) && <span><i className="cal-legend-ot" aria-hidden />{t('sum.overtime')}</span>}
          {shown.some((d) => d.paid) && <span><CheckIcon size={12} weight="bold" className="cal-legend-paid" aria-hidden />{t(filter ? 'sum.paid' : 'cal.allPaid')}</span>}
        </div>
      )}

      {/* nobody to count yet: a line on where to start beats a ledger of zeros */}
      {employees.length === 0 ? <p className="cal-empty">{t('cal.noPeople')}</p> : (
      <dl className="ledger ledger-4">
        <div><dt>{t('sum.hours')}</dt><dd className="num">{f.hm(sum('minutes'))}</dd></div>
        <div><dt>{t('sum.overtime')}</dt><dd className="num">{f.hm(sum('overtime'))}</dd></div>
        <div><dt>{t('sum.paid')}</dt><dd className="num">{f.money(sum('paid'))}</dd></div>
        <div className="ledger-pay"><dt>{t('sum.remaining')}</dt><dd className="num">{f.money(sum('remaining'))}</dd></div>
      </dl>
      )}

      <DaySheet date={day} empId={filter || undefined} onClose={() => setDay(null)} />
    </>
  )
}
