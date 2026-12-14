import { useCallback, useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { CalendarBlankIcon, ClockIcon, GearSixIcon, UsersIcon, XIcon } from '@phosphor-icons/react'
import { formatters, translator, useFmt, type Key } from './lib/i18n'
import { applyAutoClockOut, getState, save, useStore } from './lib/store'
import { syncReminders } from './lib/reminders'
import { applyWidgetOuts } from './lib/background'
import { setTrouble, useTrouble } from './lib/trouble'
import { backStack, useAppEvent, useDesk } from './components/hooks'
import { UpdateAction, updateError, updateHint } from './components/UpdateAction'
import { clockedOutText, showToast, ToastHost } from './components/toast'
import { APP_VERSION, checkForUpdate, checkIfStale, dismissUpdate, useDismissed, useUpdate } from './lib/update'
import { maybeAutoBackup } from './lib/autobackup'
import { firstOpen, Opening, Wordmark } from './components/Wordmark'
import { GuideNote, GuideSetup, PencilRing } from './components/Guide'
import { WhatsNew } from './components/WhatsNew'
import { guideTab, useGuide, type Tab } from './lib/guide'
import { markNewsSeen, useUnseenNews } from './lib/news'
import { Today } from './screens/Today'
import { Calendar } from './screens/Calendar'
import { Employees } from './screens/Employees'
import { Settings } from './screens/Settings'

const TABS: [Tab, Key, typeof ClockIcon][] = [
  ['today', 'nav.today', ClockIcon],
  ['calendar', 'nav.calendar', CalendarBlankIcon],
  ['employees', 'nav.employees', UsersIcon],
  ['settings', 'nav.settings', GearSixIcon],
]

/**
 * When the app opens or returns: shifts clocked out on the widget are written down, at their own
 * times; then shifts past the auto-close cap close at it. Both are said, with an Undo, because they
 * change paid hours. Last, an automatic backup is kept if the newest is a day old.
 */
async function openingChecks() {
  const outs = await applyWidgetOuts()
  const { closed, undo } = applyAutoClockOut()
  const { settings, employees } = getState()
  const f = formatters(settings)
  const news: { text: string; undo: () => void }[] = []
  if (outs && outs.closed.length + outs.dropped.length) news.push({ text: clockedOutText(f, outs), undo: outs.undo })
  if (closed.length) {
    const h = f.hm(settings.autoOutHrs * 60)
    const name = employees.find((e) => e.id === closed[0].empId)?.name ?? ''
    news.push({ text: closed.length === 1 ? f.t('toast.autoClosed', { name, date: f.day(closed[0].date), h }) : f.t('toast.autoClosedN', { n: closed.length, h }), undo })
  }
  if (news.length) showToast(news.map((n) => n.text).join('\n'), () => news.forEach((n) => n.undo()), 15_000)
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
  const desk = useDesk()
  const elsewhere = guideTab(guide, tab, employees.length)

  useEffect(() => {
    const html = document.documentElement
    html.lang = settings.lang
    html.dir = settings.lang === 'ar' ? 'rtl' : 'ltr'
    html.dataset.theme = settings.theme
    document.title = translator(settings.lang)('app.name')
  }, [settings.lang, settings.theme])

  // hardware back: close sheet, then leave employee detail, then go to Today, then exit
  useAppEvent('backButton', () => {
    if (backStack.length) backStack[backStack.length - 1]()
    else if (tab === 'employees' && empId) setEmpId(null)
    else if (tab !== 'today') setTab('today')
    else void CapApp.exitApp()
  })

  // update check on launch, and again when the app returns to the foreground after a while. Only
  // the Android app: updates are APKs, and the web version is always the latest when it loads.
  useEffect(() => { if (Capacitor.isNativePlatform()) void checkForUpdate({ quiet: true }) }, [])
  useEffect(() => { void openingChecks() }, [])
  useAppEvent('resume', () => {
    checkIfStale()
    void openingChecks()
  })

  // a name tapped on the widget: daftar://person/<id>, from WidgetTapActivity
  useAppEvent('appUrlOpen', ({ url }) => {
    const id = url.match(/^daftar:\/\/person\/(.+)$/)?.[1]
    if (!id) return
    setTab('employees')
    setEmpId(decodeURIComponent(id))
  })

  // keep the widget and the still-on-the-clock reminder in step with open shifts and their settings
  useEffect(() => {
    void syncReminders(getState())
  }, [settings.remindAt, settings.autoOutHrs, settings.lang, settings.clock, entries, employees])

  return (
    <div className={`app${guiding || trouble ? ' has-top' : ''}`}>
      {(guiding || trouble) && (
        <div className="app-top">
          {guiding && <GuideNote tab={tab} person={tab === 'employees' && empId != null} go={elsewhere} />}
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
        {desk && <Wordmark />}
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
  const dismissed = useDismissed('version' in state ? state.version : '')
  if ((state.status !== 'available' && state.status !== 'downloading') || dismissed) return null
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
