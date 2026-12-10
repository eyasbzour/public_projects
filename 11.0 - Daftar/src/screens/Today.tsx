import { useState } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { useFmt } from '../i18n'
import { entryMinutes, isLive } from '../pay'
import { clockIn, clockOut, clockOutAll, isoDate, matchesSearch, openEntry, restoreEntries, resumeEntry, sortByName, useStore, type Employee } from '../store'
import { showToast } from '../toast'
import { Empty, SearchField, useNow } from '../ui'
import { EmployeeForm } from './Employees'

/** Above this many people Today gets a search box. */
const SEARCH_FROM = 8

export function Today({ goSettings }: { goSettings: () => void }) {
  const { employees, entries, settings } = useStore()
  const f = useFmt()
  const { t } = f
  const now = useNow(20_000)
  const today = isoDate(now)
  const [adding, setAdding] = useState(false)
  const [choosing, setChoosing] = useState<string | null>(null)
  const [q, setQ] = useState('')

  const everyone = sortByName(employees, f.locale)
  const people = everyone.filter((e) => matchesSearch(e, q))
  // whoever is on the clock comes first, so the supervisor doesn't scan the whole team
  const onShift = people.filter((e) => openEntry(entries, e.id))
  const others = people.filter((e) => !openEntry(entries, e.id))
  const onShiftCount = everyone.filter((e) => openEntry(entries, e.id)).length
  const liveCount = entries.filter((e) => isLive(e, now.getTime())).length
  const longDate = new Intl.DateTimeFormat(f.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(now)

  const clockEveryoneOut = () => {
    const before = clockOutAll()
    showToast(t('toast.clockedOutAll', { n: before.length }), () => restoreEntries(before))
  }

  const row = (emp: Employee) => {
    const open = openEntry(entries, emp.id)
    const done = entries.filter((e) => e.empId === emp.id && e.date === today && e !== open).reduce((n, e) => n + entryMinutes(e), 0)
    const worked = done + (open ? entryMinutes(open, now.getTime()) : 0)
    // the latest timed shift already clocked out today, which "Resume" reopens
    const last = entries
      .filter((e) => e.empId === emp.id && e.date === today && e.start && e.end)
      .sort((a, b) => b.start!.localeCompare(a.start!))[0]
    const onClockIn = () => (last ? setChoosing(emp.id) : clockIn(emp.id))
    return (
      <li key={emp.id} className={`clock-row${open ? ' is-in' : ''}`}>
        <div className="clock-who">
          <span className="clock-name" dir="auto">{emp.name}</span>
          <span className="clock-sub num">
            {open ? t('clock.since', { time: open.start! }) : worked ? t('clock.today', { h: f.hm(worked) }) : t('clock.idle')}
          </span>
        </div>
        {open && <span className="clock-timer num">{f.hm(worked)}</span>}
        {choosing !== emp.id && (
          <button className={`btn ${open ? 'btn-ink' : 'btn-primary'}`} onClick={() => (open ? clockOut(open) : onClockIn())}>
            {open ? t('clock.out') : t('clock.in')}
          </button>
        )}
        {choosing === emp.id && last && (
          <div className="clock-choice">
            <button className="btn btn-secondary btn-small" onClick={() => { resumeEntry(last); setChoosing(null) }}>
              {t('clock.resume', { time: last.start! })}
            </button>
            <button className="btn btn-primary btn-small" onClick={() => { clockIn(emp.id); setChoosing(null) }}>
              {t('clock.newShift')}
            </button>
            <button className="icon-btn" aria-label={t('common.cancel')} onClick={() => setChoosing(null)}><XIcon size={18} /></button>
          </div>
        )}
      </li>
    )
  }

  return (
    <>
      <header className="top">
        <div>
          <h1>{t('nav.today')}</h1>
          <p className="muted">{longDate}{onShiftCount > 0 && <> · <span className="live">{t('today.onShift', { n: onShiftCount })}</span></>}</p>
        </div>
        <span className="wordmark" role="img" aria-label={t('app.name')} />
      </header>

      {settings.rate === 0 && everyone.some((e) => e.rate == null) && (
        <div className="notice">
          <span>{t('rate.missing')}</span>
          <button className="btn btn-small" onClick={goSettings}>{t('rate.fix')}</button>
        </div>
      )}

      {everyone.length === 0 ? (
        <Empty
          title={t('today.empty')}
          hint={t('today.emptyHint')}
          action={<button className="btn btn-primary" onClick={() => setAdding(true)}><PlusIcon size={18} />{t('emp.add')}</button>}
        />
      ) : (
        <>
          {everyone.length > SEARCH_FROM && (
            <div className="sticky-search"><SearchField value={q} onChange={setQ} placeholder={t('emp.search')} /></div>
          )}
          {people.length === 0 && <p className="muted pad">{t('emp.noMatch', { q: q.trim() })}</p>}
          {onShift.length > 0 && (
            <section className="today-group">
              <div className="today-group-head">
                <h2>{t('today.onShiftGroup')}</h2>
                {liveCount >= 2 && !q.trim() && (
                  <button className="btn btn-secondary btn-small" onClick={clockEveryoneOut}>{t('today.clockOutAll')}</button>
                )}
              </div>
              <ul className="list">{onShift.map(row)}</ul>
            </section>
          )}
          {others.length > 0 && (
            <section className="today-group">
              {onShift.length > 0 && <div className="today-group-head"><h2>{t('today.othersGroup')}</h2></div>}
              <ul className="list">{others.map(row)}</ul>
            </section>
          )}
        </>
      )}
      <EmployeeForm open={adding} onClose={() => setAdding(false)} />
    </>
  )
}
