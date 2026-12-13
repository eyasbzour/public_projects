import { useState } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { defaultRate, entryMinutes, isLive, ownRate, toMin } from '../lib/pay'
import { clockIn, clockOut, clockOutAll, openEntry, restoreEntries, resumeEntry, unaddEntry, useStore } from '../lib/store'
import { isoDate } from '../lib/dates'
import { matchesSearch, sortByName } from '../lib/names'
import { type Employee, type Entry } from '../lib/types'
import { showToast } from '../components/toast'
import { Empty, PickBox, SearchField, SelectToggle } from '../components/ui'
import { useBack, useNow } from '../components/hooks'
import { Wordmark } from '../components/Wordmark'
import { PencilRing } from '../components/Guide'
import { useGuide } from '../lib/guide'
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
  const guide = useGuide()
  const [choosing, setChoosing] = useState<string | null>(null)
  const [q, setQ] = useState('')
  // ticking people to clock several in or out at once; null while not choosing
  const [picked, setPicked] = useState<Set<string> | null>(null)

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

  // every clock action says what it did, with an Undo, like clocking everyone out
  const doClockIn = (emp: Employee) => {
    const id = clockIn(emp.id)
    showToast(t('toast.clockedIn', { name: emp.name }), () => unaddEntry(id))
  }
  const doClockOut = (emp: Employee, open: Entry) => {
    const mins = clockOut(open)
    showToast(mins == null ? t('toast.clockOutDropped', { name: emp.name }) : t('toast.clockedOut', { name: emp.name, h: f.hm(mins) }), () => restoreEntries([open]))
  }
  const pick = (ids: string[], on: boolean) => setPicked((p) => {
    const next = new Set(p)
    for (const id of ids) if (on) next.add(id); else next.delete(id)
    return next
  })
  useBack(picked != null, () => setPicked(null))
  const picking = picked ? ' is-picking' : ''
  const pickedIn = others.filter((e) => picked?.has(e.id))
  const pickedOut = onShift.filter((e) => picked?.has(e.id))
  const clockInPicked = () => {
    const ids = pickedIn.map((e) => clockIn(e.id))
    showToast(t('toast.clockedInN', { n: ids.length }), () => ids.forEach(unaddEntry))
    setPicked(null)
  }
  const clockOutPicked = () => {
    const open = pickedOut.map((e) => openEntry(entries, e.id)!)
    open.forEach(clockOut)
    showToast(t('toast.clockedOutAll', { n: open.length }), () => restoreEntries(open))
    setPicked(null)
  }
  // a group's own "All" box: ticks everyone in it, or clears them once all are ticked
  const groupBox = (list: Employee[]) => list.length > 1 && (
    <label className="pick-all when-picking">
      <input type="checkbox" checked={list.every((e) => picked?.has(e.id))} onChange={(e) => pick(list.map((x) => x.id), e.target.checked)} />
      {t('pick.all')}
    </label>
  )

  const doResume = (emp: Employee, last: Entry) => {
    resumeEntry(last)
    showToast(t('toast.resumed', { name: emp.name }), () => restoreEntries([last]))
  }

  const row = (emp: Employee) => {
    const open = openEntry(entries, emp.id)
    const done = entries.filter((e) => e.empId === emp.id && e.date === today && e !== open).reduce((n, e) => n + entryMinutes(e), 0)
    const worked = done + (open ? entryMinutes(open, now.getTime()) : 0)
    // the latest timed shift already clocked out today, which "Resume" reopens
    const last = entries
      .filter((e) => e.empId === emp.id && e.date === today && e.start && e.end)
      .sort((a, b) => b.start!.localeCompare(a.start!))[0]
    // came in later than work starts (Settings), on their first shift of the day; a few minutes are no news
    const first = entries.filter((e) => e.empId === emp.id && e.date === today && e.start).sort((a, b) => a.start!.localeCompare(b.start!))[0]
    const late = settings.dayStart && open && open === first ? toMin(open.start!) - toMin(settings.dayStart) : 0
    const onClockIn = () => (last ? setChoosing(emp.id) : doClockIn(emp))
    return (
      <li key={emp.id} className={`clock-row${open ? ' is-in' : ''}`}>
        <PickBox label={emp.name} checked={picked?.has(emp.id) ?? false} onChange={(on) => pick([emp.id], on)} />
        <div className="clock-who">
          <span className="clock-name" dir="auto">{emp.name}</span>
          <span className="clock-sub num">
            {open ? t('clock.since', { time: f.time(open.start!) }) : worked ? t('clock.today', { h: f.hm(worked) }) : t('clock.idle')}
            {late > settings.lateGrace && <><span className="late">{t('clock.late', { h: f.hm(late) })}</span></>}
          </span>
        </div>
        {open && <span className="clock-timer num">{f.hm(worked)}</span>}
        {choosing !== emp.id && (
          <button className={`btn ${open ? 'btn-ink' : 'btn-primary'}`} onClick={() => (open ? doClockOut(emp, open) : onClockIn())}>
            {open ? t('clock.out') : t('clock.in')}
            {guide === 'clock' && emp === others[0] && <PencilRing />}
          </button>
        )}
        {choosing === emp.id && (
          <button className="icon-btn" aria-label={t('common.cancel')} onClick={() => setChoosing(null)}><XIcon size={18} /></button>
        )}
        {choosing === emp.id && last && (
          <div className="clock-choice">
            <button className="btn btn-secondary btn-small" onClick={() => { doResume(emp, last); setChoosing(null) }}>
              {t('clock.resume', { time: f.time(last.start!) })}
            </button>
            <button className="btn btn-primary btn-small" onClick={() => { doClockIn(emp); setChoosing(null) }}>
              {t('clock.newShift')}
            </button>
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
        <Wordmark />
      </header>

      {defaultRate(settings) === 0 && everyone.some((e) => ownRate(e, settings) == null) && (
        <div className="notice">
          <span>{t(settings.payBy === 'day' ? 'rate.missingDay' : 'rate.missing')}</span>
          <button className="btn btn-small" onClick={goSettings}>{t('rate.fix')}</button>
        </div>
      )}

      {everyone.length === 0 ? (
        <Empty
          title={t('today.empty')}
          hint={t('today.emptyHint')}
          action={<button className="btn btn-primary" onClick={() => setAdding(true)}><PlusIcon size={18} />{t('emp.add')}{guide === 'add' && <PencilRing />}</button>}
        />
      ) : (
        <>
          {everyone.length > SEARCH_FROM && (
            <div className="sticky-search"><SearchField value={q} onChange={setQ} placeholder={t('emp.search')} /></div>
          )}
          {everyone.length > 1 && (
            <div className={`list-head${picking}`}>
              <div className="list-head-swap">
                <div className="when-picking">
                  {onShift.length === 0 && groupBox(others)}
                  <span>{t('bulk.picked', { n: pickedIn.length + pickedOut.length })}</span>
                </div>
                {liveCount >= 2 && !q.trim() && (
                  <div className="when-not">
                    <span className="spacer" />
                    <button className="btn btn-secondary btn-small" onClick={clockEveryoneOut}>{t('today.clockOutAll')}</button>
                  </div>
                )}
              </div>
              <SelectToggle picking={picked != null} onClick={() => { setChoosing(null); setPicked(picked ? null : new Set()) }} />
            </div>
          )}
          {people.length === 0 && <p className="muted pad">{t('emp.noMatch', { q: q.trim() })}</p>}
          {onShift.length > 0 && (
            <section className={`today-group${picking}`}>
              <div className="today-group-head">
                <h2>{t('today.onShiftGroup')}</h2>
                {groupBox(onShift)}
              </div>
              <ul className="list">{onShift.map(row)}</ul>
            </section>
          )}
          {others.length > 0 && (
            <section className={`today-group${picking}`}>
              {/* with nobody on shift there is one group, and its All box is in the line above */}
              {onShift.length > 0 && <div className="today-group-head"><h2>{t('today.othersGroup')}</h2>{groupBox(others)}</div>}
              <ul className="list">{others.map(row)}</ul>
            </section>
          )}
        </>
      )}
      <div className={`pick-bar${picked ? ' is-on' : ''}`}>
        {picked && <>
          {pickedIn.length + pickedOut.length === 0 && <span className="muted">{t('today.pickHint')}</span>}
          {pickedIn.length > 0 && <button className="btn btn-primary" onClick={clockInPicked}>{t('clock.inN', { n: pickedIn.length })}</button>}
          {pickedOut.length > 0 && <button className="btn btn-ink" onClick={clockOutPicked}>{t('clock.outN', { n: pickedOut.length })}</button>}
        </>}
      </div>
      <EmployeeForm open={adding} onClose={() => setAdding(false)} />
    </>
  )
}
