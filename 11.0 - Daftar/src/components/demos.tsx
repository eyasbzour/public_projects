import type { CSSProperties } from 'react'
import { BellRingingIcon, BookOpenIcon, CheckCircleIcon, HandPointingIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { isoDate } from '../lib/dates'
import { useStore } from '../lib/store'
import { Word } from './Wordmark'

/*
 * The What's New demos: each acts out one feature with the app's own pieces, in the phone's own
 * language, currency and theme. All timing is in index.css ("demos"), as keyframes that end on the
 * resting styles, so with motion reduced a demo is simply its last frame. `--d` is when a part starts.
 */
const at = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

const useNames = () => useFmt().t('demo.names').split(',')

/** The widget on a home screen; a finger pulls it taller and the rest of the names come into view. */
export function WidgetDemo() {
  const { t, time } = useFmt()
  const names = useNames()
  const since = ['07:55', '08:00', '08:10', '09:30']
  return (
    <div className="demo demo-home">
      <div className="demo-apps">{Array.from({ length: 8 }, (_, i) => <i key={i} />)}</div>
      <div className="demo-widget">
        <strong className="num"><Word id="demo" />{t('widget.many', { n: names.length })}</strong>
        {names.map((name, i) => (
          <span key={name} className={i > 1 ? 'is-late' : undefined} style={at(i > 1 ? 1900 + i * 110 : 450 + i * 130)}>
            <b>{name}</b><span className="num">{time(since[i])}</span><em>{t('widget.out')}</em>
          </span>
        ))}
      </div>
      <HandPointingIcon className="demo-hand" size={34} weight="fill" />
    </div>
  )
}

/** On the widget, a finger taps Out beside the second name: the time is noted and the button becomes Undo. */
export function WidgetOutDemo() {
  const { t, time } = useFmt()
  const names = useNames().slice(0, 4)
  const since = ['07:55', '08:00', '08:10', '09:30']
  return (
    <div className="demo demo-home">
      <div className="demo-widget demo-widget-out">
        <strong className="num">
          <Word id="demo-out" />
          <span className="demo-swap"><span>{t('widget.many', { n: names.length })}</span><span>{t('widget.many', { n: names.length - 1 })}</span></span>
        </strong>
        {names.map((name, i) => (
          <span key={name} className={i === 1 ? 'is-out' : undefined} style={at(300 + i * 90)}>
            <b>{name}</b>
            {i === 1 ? <>
              <span className="num demo-swap"><span>{time(since[i])}</span><span>{t('widget.out')} {time('17:02')}</span></span>
              <em className="demo-swap"><span>{t('widget.out')}</span><span>{t('common.undo')}</span></em>
            </> : <><span className="num">{time(since[i])}</span><em>{t('widget.out')}</em></>}
          </span>
        ))}
      </div>
      <HandPointingIcon className="demo-hand demo-tap" size={34} weight="fill" />
    </div>
  )
}

/** A day goes round on the clock, nobody clocks out, and the shift closes at the limit. */
export function AutoOutDemo() {
  const { t, time, hm, day } = useFmt()
  const [name] = useNames()
  const cap = 12
  return (
    <div className="demo demo-auto">
      <svg className="demo-clock" viewBox="-50 -50 100 100">
        <circle r="46" />
        {Array.from({ length: 12 }, (_, i) => <line key={i} y1="-40" y2={i % 3 ? -37 : -34} transform={`rotate(${i * 30})`} />)}
        <line className="demo-hour" y2="-21" />
        <line className="demo-minute" y2="-32" />
        <circle className="demo-pin" r="3" />
      </svg>
      <div className="clock-row demo-shift">
        <span className="demo-shift-live" />
        <div className="clock-who">
          <span className="clock-name">{name}</span>
          <span className="clock-sub num demo-swap">
            <span>{t('clock.since', { time: time('08:00') })}</span>
            <span>{t('clock.today', { h: hm(cap * 60) })}</span>
          </span>
        </div>
        <span className="clock-timer num demo-count">
          <span>{Array.from({ length: cap + 1 }, (_, h) => <i key={h}>{hm(h * 60)}</i>)}</span>
        </span>
      </div>
      <div className="toast demo-toast">
        <span>{t('toast.autoClosed', { name, date: day(isoDate(new Date())), h: hm(cap * 60) })}</span>
        <span className="toast-undo">{t('common.undo')}</span>
      </div>
    </div>
  )
}

/** A locked phone at night: the minute turns, and the notification drops in. */
export function RemindDemo() {
  const { t, time, listSep } = useFmt()
  const names = useNames()
  return (
    <div className="demo demo-night">
      <div className="demo-time num demo-swap">
        <span>{time('20:59')}</span>
        <span>{time('21:00')}</span>
      </div>
      <div className="demo-note">
        <span className="demo-note-icon"><BellRingingIcon size={20} weight="fill" /></span>
        <span><strong>{t('remind.title')}</strong><span>{names.slice(0, 3).join(listSep)}</span></span>
      </div>
    </div>
  )
}

/** Day after day a copy lands on the pile; with five kept, the oldest drops off the end. */
export function BackupsDemo() {
  const { day } = useFmt()
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return isoDate(d) })
  return (
    <div className="demo demo-backups">
      <div className="demo-pile">
        <ul>
          {days.map((d, i) => (
            <li key={d} style={at(250 + (days.length - 1 - i) * 440)}>
              <BookOpenIcon size={20} /><span className="num">{day(d)}</span><CheckCircleIcon size={20} weight="fill" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** A report comes out plain, then the business writes itself across the top. */
export function ReportDemo() {
  const { t, hm, money } = useFmt()
  const { settings } = useStore()
  const names = useNames()
  const rows = [42, 38.5, 45].map((h, i) => ({ name: names[i], h, pay: h * 30 }))
  return (
    <div className="demo demo-desk">
      <div className="demo-paper">
        <strong className="demo-write" style={at(1150)}>{settings.bizName || t('demo.biz')}</strong>
        <span className="demo-write num" style={at(1900)}><span className="ltr">{settings.bizPhone || '050 123 4567'}</span></span>
        <table>
          <thead><tr><th>{t('x.employee')}</th><th>{t('sum.hours')}</th><th>{t('sum.pay')}</th></tr></thead>
          <tbody className="num">
            {rows.map((r) => <tr key={r.name}><td>{r.name}</td><td>{hm(r.h * 60)}</td><td>{money(r.pay)}</td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  )
}
