import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CaretRightIcon } from '@phosphor-icons/react'
import { CURRENCIES, useFmt, type Key } from '../lib/i18n'
import { guidePerson, setGuide, useGuide } from '../lib/guide'
import { sortByName } from '../lib/names'
import { openEntry, saveSettings, useStore } from '../lib/store'
import type { Lang, PayBy } from '../lib/types'
import { RestoreSheet } from '../screens/Restore'
import { NumberInput } from '../screens/Settings'
import { Picker } from './pickers/Picker'
import { Sheet } from './Sheet'
import { Field, Segmented } from './ui'

const STEPS = ['setup', 'add', 'clock', 'see', 'calendar'] as const

/** A loose pencil loop, a little over one turn, around a w × h box with `pad` to spare. */
function loop(w: number, h: number, pad: number) {
  const [rx, ry] = [w / 2 + pad, h / 2 + pad]
  const pts: string[] = []
  for (let a = -115; a <= 285; a += 5) {
    const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]
    // nearer a rounded box than an ellipse, so it clears a wide button's corners; the pen drifts out as it goes
    const drift = 1 + 0.02 * Math.sin(a / 38)
    const out = ((a + 115) / 400) * 4
    const round = (v: number, r: number) => Math.sign(v) * Math.abs(v) ** 0.55 * (r * drift + out)
    pts.push(`${(w / 2 + round(c, rx)).toFixed(1)} ${(h / 2 + round(s, ry)).toFixed(1)}`)
  }
  return `M${pts.join('L')}`
}

/** Circles the button it is put inside, in pencil. A negative `pad` keeps it within the button. */
export function PencilRing({ pad = 5 }: { pad?: number }) {
  const ref = useRef<SVGSVGElement>(null)
  const [d, setD] = useState('')
  useLayoutEffect(() => {
    const box = ref.current!.parentElement!
    box.style.position = 'relative'
    // also when its text changes language, or the phone turns
    const size = new ResizeObserver(() => setD(loop(box.offsetWidth, box.offsetHeight, pad)))
    size.observe(box)
    return () => { size.disconnect(); box.style.position = '' }
  }, [pad])
  return <svg ref={ref} className="pencil-ring" aria-hidden><path d={d} pathLength={100} /></svg>
}

/**
 * The note over the screen that says what to do next. It never covers or blocks anything: the app
 * stays fully usable, and doing the thing it asks for moves it on.
 */
export function GuideNote({ tab, person, go }: { tab: string; person: boolean; go: Key | null }) {
  const { employees, entries } = useStore()
  const f = useFmt()
  const { t } = f
  const step = useGuide()
  const running = employees.filter((e) => openEntry(entries, e.id)).length
  const was = useRef({ people: employees.length, running })
  useEffect(() => {
    if (step === 'add' && employees.length > was.current.people) setGuide('clock')
    if (step === 'clock' && running > was.current.running) setGuide('see')
    was.current = { people: employees.length, running }
  }, [step, employees.length, running])

  if (step === 'done' || step === 'setup') return null
  const people = sortByName(employees, f.locale)
  const name = (step === 'clock' ? people.find((e) => !openEntry(entries, e.id)) ?? people[0] : guidePerson(people, entries))?.name ?? ''
  const text = step === 'add'
    ? go ? t('guide.addTab', { tab: t(go) }) : tab === 'employees' && people.length ? t('guide.addMore') : t('guide.addFirst')
    : step === 'clock'
      ? go ? t('guide.clockTab') : t('guide.clock', { name })
      : step === 'calendar' ? t(go ? 'guide.calendarTab' : 'guide.calendar')
      : step === 'days' ? t('guide.days')
      : person ? t('guide.person') : go ? t(running ? 'guide.seeRunning' : 'guide.seeTab') : t('guide.see', { name })
  const i = STEPS.indexOf(step === 'days' ? 'calendar' : step)
  return (
    <aside className="guide">
      <p key={text} className="guide-text" role="status">{text}</p>
      <div className="guide-foot">
        <span className="guide-count num" aria-label={t('guide.step', { i: i + 1, n: STEPS.length })}>
          {STEPS.map((s, n) => <i key={s} className={n < i ? 'is-past' : n === i ? 'is-now' : undefined} />)}
        </span>
        {step !== 'days' && <button className="btn btn-ghost btn-small" onClick={() => setGuide('done')}>{t('guide.skip')}</button>}
        {/* with nobody to show, the next step has nothing to point at */}
        {employees.length > 0 && (step === 'add' || step === 'clock' || (step === 'see' && person)) && <button className="btn btn-secondary btn-small" onClick={() => setGuide(STEPS[i + 1])}>{t('common.next')}</button>}
        {step === 'days' && <button className="btn btn-primary btn-small" onClick={() => setGuide('done')}>{t('common.done')}</button>}
      </div>
    </aside>
  )
}

/** The guide's first step: the few settings that everything else is worked out from. */
export function GuideSetup({ open }: { open: boolean }) {
  const { settings, employees } = useStore()
  const { t } = useFmt()
  const byDay = settings.payBy === 'day'
  const next = () => setGuide('add')
  const [restoring, setRestoring] = useState(false)
  // someone moving from another phone: once their people are here, there is nothing left to set up
  const was = useRef(employees.length)
  useEffect(() => {
    if (open && employees.length > was.current) setGuide('done')
    was.current = employees.length
  }, [open, employees.length])
  return (
    <>
    <Sheet open={open} onClose={next} title={t('guide.setup')}>
      <div className="stack">
        <Field label={t('set.lang')}>
          <Segmented<Lang> value={settings.lang} onChange={(lang) => saveSettings({ lang })} options={[['en', 'English'], ['ar', 'العربية']]} />
        </Field>
        <Field label={t('set.payBy')}>
          <Segmented<PayBy> value={settings.payBy} onChange={(payBy) => saveSettings({ payBy })} options={[['hour', t('set.byHour')], ['day', t('set.byDay')]]} />
        </Field>
        <div className="row-2">
          <Field label={t(byDay ? 'set.dayRate' : 'set.rate')}>
            {byDay
              ? <NumberInput key="dayRate" value={settings.dayRate} off="0" onCommit={(dayRate) => saveSettings({ dayRate })} />
              : <NumberInput key="rate" value={settings.rate} off="0" onCommit={(rate) => saveSettings({ rate })} />}
          </Field>
          <Field label={t('set.currency')}>
            <Picker value={settings.currency} onChange={(currency) => saveSettings({ currency })} title={t('set.currency')} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
          </Field>
        </div>
        <p className="field-hint">{t('guide.setupHint')}</p>
        {!employees.length && (
          <button type="button" className="link-row" onClick={() => setRestoring(true)}>
            <span>
              <span className="field-label">{t('guide.moving')}</span>
              <span className="field-hint">{t('guide.movingHint')}</span>
            </span>
            <CaretRightIcon size={18} className="flip" aria-hidden />
          </button>
        )}
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={() => setGuide('done')}>{t('guide.skip')}</button>
          <span className="spacer" />
          <button type="button" className="btn btn-primary" onClick={next}>{t('common.next')}</button>
        </div>
      </div>
    </Sheet>
    <RestoreSheet open={restoring} onClose={() => setRestoring(false)} />
    </>
  )
}
