import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { CalendarBlankIcon, ClockIcon, GearSixIcon, UsersIcon, XIcon } from '@phosphor-icons/react'
import { translator, useFmt, type Key } from './lib/i18n'
import { applyAutoClockOut, getState, useStore } from './lib/store'
import { syncReminders } from './lib/reminders'
import { applyPendingClosures } from './lib/background'
import { syncWidget } from './lib/widget'
import { backStack } from './components/hooks'
import { UpdateAction, updateError, updateHint } from './components/UpdateAction'
import { ToastHost } from './components/toast'
import { APP_VERSION, checkForUpdate, checkIfStale, dismissUpdate, isDismissed, useUpdate } from './lib/update'
import { maybeAutoBackup } from './lib/autobackup'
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

export default function App() {
  const { settings, entries, employees } = useStore()
  const { t } = useFmt()
  const [tab, setTab] = useState<Tab>('today')
  const [empId, setEmpId] = useState<string | null>(null)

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

  // shifts that ran past the auto-close cap close at the cap when the app opens or returns;
  // the same moments keep an automatic backup on the phone when the last one is a day old
  useEffect(() => {
    void applyPendingClosures().then(() => { applyAutoClockOut(getState().settings.autoOutHrs); void maybeAutoBackup(getState(), APP_VERSION) })
  }, [])
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('resume', () => {
      void applyPendingClosures().then(() => { applyAutoClockOut(getState().settings.autoOutHrs); void maybeAutoBackup(getState(), APP_VERSION) })
    })
    return () => void sub.then((s) => s.remove())
  }, [])

  // keep the still-on-the-clock reminder in step with open shifts and the chosen time
  useEffect(() => {
    void syncReminders(getState())
  }, [settings.remindAt, settings.autoOutHrs, settings.lang, entries, employees])

  // and the home-screen widget's picture of who is on the clock
  useEffect(() => {
    void syncWidget(getState())
  }, [entries, employees, settings.lang])

  return (
    <div className="app">
      <main className="screen" key={tab}>
        <UpdateBanner />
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
          </button>
        ))}
      </nav>
    </div>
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
