import { useState } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { daySoFar, defaultRate, isLive, ownRate } from '../lib/pay'
import { clockIn, clockOut, openEntry, reopen, useStore } from '../lib/store'
import { matchesSearch, sortByName } from '../lib/names'
import { type Employee, type Entry } from '../lib/types'
import { clockedOutText, showToast } from '../components/toast'
import { Empty, SearchField } from '../components/ui'
import { PickAll, PickBox, SelectToggle, usePicking } from '../components/picking'
import { useDesk, useNow } from '../components/hooks'
import { Wordmark } from '../components/Wordmark'
import { PencilRing } from '../components/Guide'
import { useGuide } from '../lib/guide'
import { ForgottenSheet } from './Day'
import { EmployeeForm } from './Employees'

/** Above this many people Today gets a search box. */
const SEARCH_FROM = 8

export function Today({ goSettings }: { goSettings: () => void }) {
  const { employees, entries, settings } = useStore()
  const f = useFmt()
  const { t } = f
  const now = useNow(20_000)
  const [adding, setAdding] = useState(false)
  const guide = useGuide()
  const desk = useDesk() // both groups side by side, always, so clocking in moves a row and not the page
  const [choosing, setChoosing] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const picking = usePicking() // to clock several in or out at once
  // open for over a day, so clocking out asks when each one ended, one after another
  const [forgotten, setForgotten] = useState<Entry[]>([])

  const everyone = sortByName(employees, f.locale)
  const people = everyone.filter((e) => matchesSearch(e, q))
  // whoever is on the clock comes first, so the supervisor doesn't scan the whole team
  const onShift = people.filter((e) => openEntry(entries, e.id))
  const others = people.filter((e) => !openEntry(entries, e.id))
  const onShiftCount = everyone.filter((e) => openEntry(entries, e.id)).length
  const liveCount = entries.filter((e) => isLive(e, now.getTime())).length
  const longDate = new Intl.DateTimeFormat(f.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(now)

  // every clock action says what it did, with an Undo
  const doClockIn = (emps: Employee[]) => {
    const undo = clockIn(emps.map((e) => e.id))
    showToast(emps.length === 1 ? t('toast.clockedIn', { name: emps[0].name }) : t('toast.clockedInN', { n: emps.length }), undo)
  }
  const doClockOut = (emps: Employee[]) => {
    const open = emps.map((e) => openEntry(entries, e.id)!)
    const out = clockOut(open.map((e) => e.id))
    const ended = new Set([...out.closed, ...out.dropped].map((e) => e.id))
    if (ended.size) showToast(clockedOutText(f, out), out.undo)
    setForgotten(open.filter((e) => !ended.has(e.id)))
  }
  // from everyone, not just the people a search is showing
  const pickedOut = everyone.filter((e) => picking.has(e.id) && openEntry(entries, e.id))
  const pickedIn = everyone.filter((e) => picking.has(e.id) && !openEntry(entries, e.id))
  const groupBox = (list: Employee[]) => <PickAll picking={picking} ids={list.map((e) => e.id)} className=" when-picking" />

  const doResume = (emp: Employee, last: Entry) => {
    const undo = reopen([last])
    showToast(t('toast.resumed', { name: emp.name }), undo)
  }

  const row = (emp: Employee) => {
    // with a shift already ended today, Clock in asks whether to resume it
    const { open, last, minutes, late } = daySoFar(emp.id, entries, settings, now)
    const onClockIn = () => (last ? setChoosing(emp.id) : doClockIn([emp]))
    return (
      <li key={emp.id} className={`clock-row${open ? ' is-in' : ''}`}>
        <PickBox picking={picking} id={emp.id} label={emp.name} />
        <div className="clock-who">
          <span className="clock-name" dir="auto">{emp.name}</span>
          <span className="clock-sub num">
            {open ? t('clock.since', { time: f.time(open.start!) }) : minutes ? t('clock.today', { h: f.hm(minutes) }) : t('clock.idle')}
            {late > 0 && <><span className="late">{t('clock.late', { h: f.hm(late) })}</span></>}
          </span>
        </div>
        {open && <span className="clock-timer num">{f.hm(minutes)}</span>}
        {choosing !== emp.id && (
          <button className={`btn ${open ? 'btn-ink' : 'btn-primary'}`} onClick={() => (open ? doClockOut([emp]) : onClockIn())}>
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
            <button className="btn btn-primary btn-small" onClick={() => { doClockIn([emp]); setChoosing(null) }}>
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
        {!desk && <Wordmark />}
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
            <div className={`list-head${picking.cls}`}>
              <div className="list-head-swap">
                <div className="when-picking">
                  {onShift.length === 0 && !desk && groupBox(others)}
                  <span>{t('bulk.picked', { n: pickedIn.length + pickedOut.length })}</span>
                </div>
                {liveCount >= 2 && !q.trim() && (
                  <div className="when-not">
                    <span className="spacer" />
                    <button className="btn btn-secondary btn-small" onClick={() => doClockOut(everyone.filter((e) => openEntry(entries, e.id)))}>{t('today.clockOutAll')}</button>
                  </div>
                )}
              </div>
              <SelectToggle picking={picking} onClick={() => { setChoosing(null); picking.toggle() }} />
            </div>
          )}
          {people.length === 0 && <p className="muted pad">{t('emp.noMatch', { q: q.trim() })}</p>}
          <div className="today-groups">
          {(onShift.length > 0 || (desk && people.length > 0)) && (
            <section className={`today-group${picking.cls}`}>
              <div className="today-group-head">
                <h2>{t('today.onShiftGroup')}</h2>
                {groupBox(onShift)}
              </div>
              {onShift.length > 0 ? <ul className="list">{onShift.map(row)}</ul> : onShiftCount === 0 && <p className="group-none">{t('today.nobodyOn')}</p>}
            </section>
          )}
          {(others.length > 0 || (desk && people.length > 0)) && (
            <section className={`today-group${picking.cls}`}>
              {/* with nobody on shift there is one group, and its All box is in the line above */}
              {(onShift.length > 0 || desk) && <div className="today-group-head"><h2>{t('today.othersGroup')}</h2>{groupBox(others)}</div>}
              {others.length > 0 ? <ul className="list">{others.map(row)}</ul> : onShiftCount === everyone.length && <p className="group-none">{t('today.everyoneOn')}</p>}
            </section>
          )}
          </div>
        </>
      )}
      <div className={`pick-bar${picking.on ? ' is-on' : ''}`}>
        {picking.on && <>
          {pickedIn.length + pickedOut.length === 0 && <span className="muted">{t('today.pickHint')}</span>}
          {pickedIn.length > 0 && <button className="btn btn-primary" onClick={() => { doClockIn(pickedIn); picking.stop() }}>{t('clock.inN', { n: pickedIn.length })}</button>}
          {pickedOut.length > 0 && <button className="btn btn-ink" onClick={() => { doClockOut(pickedOut); picking.stop() }}>{t('clock.outN', { n: pickedOut.length })}</button>}
        </>}
      </div>
      <ForgottenSheet entry={forgotten[0]} onDone={() => setForgotten((list) => list.slice(1))} onClose={() => setForgotten([])} />
      <EmployeeForm open={adding} onClose={() => setAdding(false)} />
    </>
  )
}
