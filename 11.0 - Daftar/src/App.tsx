import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { CalendarBlankIcon, ClockIcon, GearSixIcon, UsersIcon, XIcon } from '@phosphor-icons/react'
import { formatters, translator, useFmt, type Key } from './lib/i18n'
import { applyAutoClockOut, getState, reopenEntries, restoreEntries, save, useStore } from './lib/store'
import { syncReminders } from './lib/reminders'
import { applyPendingClosures, applyWidgetOuts } from './lib/background'
import { syncWidget } from './lib/widget'
import { setTrouble, useTrouble } from './lib/trouble'
import { entryMinutes } from './lib/pay'
import { backStack } from './components/hooks'
import { UpdateAction, updateError, updateHint } from './components/UpdateAction'
import { showToast, ToastHost } from './components/toast'
import { APP_VERSION, checkForUpdate, checkIfStale, dismissUpdate, isDismissed, useUpdate } from './lib/update'
import { maybeAutoBackup } from './lib/autobackup'
import { firstOpen, Opening } from './components/Wordmark'
import { GuideNote, GuideSetup, PencilRing } from './components/Guide'
import { WhatsNew } from './components/WhatsNew'
import { useGuide } from './lib/guide'
import { markNewsSeen, useUnseenNews } from './lib/news'
import { Today } from './screens/Today'
import { Calendar } from './screens/Calendar'
import { Employees } from './screens/Employees'
import { Settings } from './screens/Settings'

type Tab = 'today' | 'calendar' | 'employees' | 'settings'

const TABS: [Tab, Key, typeof ClockIcon][] = [
  ['today', 'nav.today', ClockIcon],
  ['calendar', 'nav.calendar', CalendarBlankIcon],
  ['employees', 'nav.employees', UsersIcon],
  ['settings', 'nav.settings', GearSixIcon],
]

/**
 * When the app opens or returns: shifts clocked out on the widget are written down; shifts past the auto-close cap close at it, which is said with
 * an Undo because it adds paid hours; then an automatic backup is kept if the last is a day old.
 */
async function openingChecks() {
  const outs = await applyWidgetOuts() // first: these have their own end, not the cap's
  const pending = await applyPendingClosures()
  const { settings, employees } = getState()
  const closed = [...pending, ...applyAutoClockOut(settings.autoOutHrs)]
  const f = formatters(settings)
  if (closed.length) {
    const h = f.hm(settings.autoOutHrs * 60)
    const name = employees.find((e) => e.id === closed[0].empId)?.name ?? ''
    showToast(
      closed.length === 1 ? f.t('toast.autoClosed', { name, date: f.day(closed[0].date), h }) : f.t('toast.autoClosedN', { n: closed.length, h }),
      () => reopenEntries(closed),
      15_000,
    )
  } else if (outs.length) {
    const { entries } = getState()
    const name = employees.find((e) => e.id === outs[0].empId)?.name ?? ''
    const now = entries.find((e) => e.id === outs[0].id) // gone if it ended the minute it began
    showToast(
      outs.length > 1 ? f.t('toast.clockedOutAll', { n: outs.length })
        : now ? f.t('toast.clockedOut', { name, h: f.hm(entryMinutes(now)) }) : f.t('toast.clockOutDropped', { name }),
      () => restoreEntries(outs),
      15_000,
    )
  }
  void maybeAutoBackup(getState(), APP_VERSION)
}

export default function App() {
  const { settings, entries, employees } = useStore()
  const { t } = useFmt()
  const [tab, setTab] = useState<Tab>('today')
  const [empId, setEmpId] = useState<string | null>(null)
  const [opening, setOpening] = useState(firstOpen)
  const opened = useCallback(() => setOpening(false), [])
  const guide = useGuide()
  const guiding = guide !== 'setup' && guide !== 'done'
  const trouble = useTrouble()
  // the tab the guide's step happens on, when it isn't this one. Adding works on Today only while it is empty.
  const step = guide === 'days' ? tab : guide === 'calendar' ? 'calendar' : guide === 'see' || (guide === 'add' && employees.length > 0) ? 'employees' : 'today'
  const elsewhere = guiding && tab !== step && !(guide === 'add' && tab === 'employees') ? step : null

  useEffect(() => {
    const html = document.documentElement
    html.lang = settings.lang
    html.dir = settings.lang === 'ar' ? 'rtl' : 'ltr'
    html.dataset.theme = settings.theme
    document.title = translator(settings.lang)('app.name')
  }, [settings.lang, settings.theme])

  // hardware back: close sheet, then leave employee detail, then go to Today, then exit
  const onBack = useRef(() => {})
  useEffect(() => {
    onBack.current = () => {
      if (backStack.length) backStack[backStack.length - 1]()
      else if (tab === 'employees' && empId) setEmpId(null)
      else if (tab !== 'today') setTab('today')
      else CapApp.exitApp()
    }
  }, [tab, empId])
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('backButton', () => onBack.current())
    return () => void sub.then((s) => s.remove())
  }, [])

  // update check on launch, and again when the app returns to the foreground after a while. Only
  // the Android app: updates are APKs, and the web version is always the latest when it loads.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    void checkForUpdate({ quiet: true })
    const sub = CapApp.addListener('resume', checkIfStale)
    return () => void sub.then((s) => s.remove())
  }, [])

  useEffect(() => { void openingChecks() }, [])
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('resume', () => void openingChecks())
    return () => void sub.then((s) => s.remove())
  }, [])

  // a name tapped on the widget: daftar://person/<id>, from WidgetTapActivity
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('appUrlOpen', ({ url }) => {
      const id = url.match(/^daftar:\/\/person\/(.+)$/)?.[1]
      if (!id) return
      setTab('employees')
      setEmpId(decodeURIComponent(id))
    })
    return () => void sub.then((s) => s.remove())
  }, [])

  // keep the still-on-the-clock reminder in step with open shifts and the chosen time
  useEffect(() => {
    void syncReminders(getState())
  }, [settings.remindAt, settings.autoOutHrs, settings.lang, settings.clock, entries, employees])

  // and the home-screen widget's picture of who is on the clock
  useEffect(() => {
    void syncWidget(getState())
  }, [entries, employees, settings.lang, settings.clock])

  return (
    <div className={`app${guiding || trouble ? ' has-top' : ''}`}>
      {(guiding || trouble) && (
        <div>
          {guiding && <GuideNote tab={tab} person={tab === 'employees' && empId != null} go={elsewhere && `nav.${elsewhere}`} />}
          <TroubleBar />
        </div>
      )}
      <main className="screen" key={tab}>
        <UpdateBanner />
        {guide === 'done' && !opening && <NewsBanner />}
        {tab === 'today' && <Today goSettings={() => setTab('settings')} />}
        {tab === 'calendar' && <Calendar />}
        {tab === 'employees' && <Employees openId={empId} setOpenId={setEmpId} />}
        {tab === 'settings' && <Settings />}
      </main>
      <ToastHost />
      <nav className="tabs">
        {TABS.map(([id, label, Icon]) => (
          <button
            key={id}
            className="tab"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => (tab === id && id === 'employees' ? setEmpId(null) : setTab(id))}
          >
            <Icon size={24} weight={tab === id ? 'fill' : 'regular'} />
            <span>{t(label)}</span>
            {id === elsewhere && <PencilRing pad={-5} />}
          </button>
        ))}
      </nav>
      <GuideSetup open={guide === 'setup' && !opening} />
      {opening && <Opening onDone={opened} />}
    </div>
  )
}

/** Over every screen, so it is seen wherever the list is scrolled to. A failed save stays until one works. */
function TroubleBar() {
  const trouble = useTrouble()
  const { t } = useFmt()
  if (!trouble) return null
  return (
    <div className="trouble" role="alert">
      <span>{t(`trouble.${trouble}`)}</span>
      {trouble === 'save'
        ? <button className="btn btn-secondary btn-small" onClick={save}>{t('trouble.retry')}</button>
        : <button className="icon-btn" aria-label={t('common.close')} onClick={() => setTrouble(trouble, false)}><XIcon size={18} /></button>}
    </div>
  )
}

/** After an update: asks once whether to see what it added. Settings opens the same pages any time. */
function NewsBanner() {
  const unseen = useUnseenNews()
  const [features] = useState(unseen) // the pages stay while the bar goes
  const { t } = useFmt()
  const [open, setOpen] = useState(false)
  return (
    <>
      {unseen.length > 0 && (
        <div className="update-banner" role="status">
          <div className="update-text"><span>{t('news.updated')}</span></div>
          <button className="btn btn-primary btn-small" onClick={() => { setOpen(true); markNewsSeen() }}>{t('news.title')}</button>
          <button className="icon-btn" aria-label={t('common.close')} onClick={markNewsSeen}><XIcon size={18} /></button>
        </div>
      )}
      <WhatsNew open={open} features={features} onClose={() => setOpen(false)} />
    </>
  )
}

function UpdateBanner() {
  const state = useUpdate()
  const { t } = useFmt()
  if ((state.status !== 'available' && state.status !== 'downloading') || isDismissed(state.version)) return null
  const error = updateError(state, t)
  const hint = updateHint(state, t)
  return (
    <div className="update-banner" role="status">
      <div className="update-text">
        <span>{t('upd.available', { v: state.version })}</span>
        {error && <span className="field-error">{error}</span>}
        {hint && <span className="field-hint">{hint}</span>}
      </div>
      <UpdateAction state={state} />
      {state.status === 'available' && (
        <button className="icon-btn" aria-label={t('common.close')} onClick={() => dismissUpdate(state.version)}><XIcon size={18} /></button>
      )}
    </div>
  )
}
