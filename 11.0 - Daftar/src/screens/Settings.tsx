import { useState } from 'react'
import { CaretRightIcon, DownloadSimpleIcon } from '@phosphor-icons/react'
import { Capacitor } from '@capacitor/core'
import { CURRENCIES, useFmt } from '../lib/i18n'
import { addHours, isoDate } from '../lib/dates'
import { getState, parseNum, saveSettings, useStore } from '../lib/store'
import { type Lang, type PayBy, type Theme } from '../lib/types'
import { Field, Segmented } from '../components/ui'
import { UpdateAction, updateError, updateHint } from '../components/UpdateAction'
import { Picker } from '../components/pickers/Picker'
import { TimeField } from '../components/pickers/TimeField'
import { backupJson, backupName } from '../lib/backup'
import { backupTime, RestoreSheet, useAutoBackups } from './Restore'
import { WhatsNew } from '../components/WhatsNew'
import { setGuide } from '../lib/guide'
import { newsSince } from '../lib/news'
import { shareFile, textToBase64 } from '../lib/files'
import { APP_VERSION, checkForUpdate, DEVELOPER_HANDLE, DEVELOPER_PHONE, DEVELOPER_URL, useUpdate } from '../lib/update'

/**
 * Keeps the typed text locally and stores the number only once it parses. `off` is for a number
 * that 0 turns off: an empty field means 0 too, and shows this word.
 */
export function NumberInput({ value, onCommit, min = 0, max = Infinity, suffix, off }: { value: number; onCommit: (n: number) => void; min?: number; max?: number; suffix?: string; off?: string }) {
  const show = (v: number) => (off && !v ? '' : String(v))
  const read = (s: string) => (off && !s.trim() ? 0 : parseNum(s))
  const [text, setText] = useState(show(value))
  const n = read(text)
  const valid = n >= min && n <= max
  return (
    <span className="input-suffix">
      <input
        type="text"
        inputMode="decimal"
        value={text}
        placeholder={off}
        aria-invalid={!valid}
        onChange={(e) => {
          setText(e.target.value)
          const v = read(e.target.value)
          if (v >= min && v <= max) onCommit(v)
        }}
        onBlur={() => { if (!valid || (off && !n)) setText(show(value)) }}
      />
      {suffix && !(off && !text) && <span className="suffix">{suffix}</span>}
    </span>
  )
}

/**
 * The grace period, typed in minutes or hours and stored as minutes. Switching the unit keeps the
 * number and changes what it means (1, then Hours, is an hour). Empty means none: any minute late counts.
 */
function GraceInput({ minutes, onCommit }: { minutes: number; onCommit: (m: number) => void }) {
  const { t } = useFmt()
  const [unit, setUnit] = useState<'m' | 'h'>(minutes && minutes % 60 === 0 ? 'h' : 'm')
  const show = (m: number, u: 'm' | 'h') => (m ? String(u === 'h' ? +(m / 60).toFixed(2) : m) : '')
  const [text, setText] = useState(show(minutes, unit))
  const toMinutes = (s: string, u: 'm' | 'h') => (s.trim() ? Math.round(parseNum(s) * (u === 'h' ? 60 : 1)) : 0)
  const n = toMinutes(text, unit)
  const valid = n >= 0 && n <= 720
  return (
    <span className="grace">
      <input
        type="text"
        inputMode="decimal"
        value={text}
        placeholder="0"
        aria-invalid={!valid}
        onChange={(e) => {
          setText(e.target.value)
          const v = toMinutes(e.target.value, unit)
          if (v >= 0 && v <= 720) onCommit(v)
        }}
        onBlur={() => setText(show(minutes, unit))}
      />
      <Segmented label={t('set.graceUnit')} value={unit} onChange={(u) => { setUnit(u); const v = toMinutes(text, u); if (v >= 0 && v <= 720) onCommit(v) }} options={[['m', t('set.minutes')], ['h', t('set.hours')]]} />
    </span>
  )
}

export function Settings() {
  const { settings } = useStore()
  const update = useUpdate()
  const f = useFmt()
  const { t } = f
  const weekday = new Intl.DateTimeFormat(f.locale, { weekday: 'long' })
  const byDay = settings.payBy === 'day'
  const [news, setNews] = useState(false)
  const dayName = (d: number) => weekday.format(new Date(2026, 0, 4 + d)) // 4 Jan 2026 is a Sunday

  return (
    <>
      <header className="top"><h1>{t('nav.settings')}</h1></header>

      <section className="group">
        <h2 className="group-title">{t('set.biz')}</h2>
        <Field label={t('set.bizName')} hint={t('set.bizHint')}>
          <input type="text" value={settings.bizName} onChange={(e) => saveSettings({ bizName: e.target.value })} />
        </Field>
        <Field label={t('set.bizPhone')}>
          <input type="tel" inputMode="tel" value={settings.bizPhone} onChange={(e) => saveSettings({ bizPhone: e.target.value })} />
        </Field>
      </section>

      <section className="group">
        <h2 className="group-title">{t('set.pay')}</h2>
        <Field label={t('set.payBy')}>
          <Segmented<PayBy> value={settings.payBy} onChange={(payBy) => saveSettings({ payBy })} options={[['hour', t('set.byHour')], ['day', t('set.byDay')]]} />
        </Field>
        {byDay ? (
          <>
            <Field label={t('set.dayRate')}>
              <NumberInput key="dayRate" value={settings.dayRate} suffix={settings.currency} onCommit={(dayRate) => saveSettings({ dayRate })} />
            </Field>
            <Field
              label={t('set.shortDay')}
              hint={settings.shortDay === 'full' ? t('set.shortFullHint') : t('set.shortPartHint', { hours: f.hm(Math.round(settings.dayHours * 30)), amount: f.money(settings.dayRate / 2) })}
            >
              <Segmented value={settings.shortDay} onChange={(shortDay) => saveSettings({ shortDay })} options={[['part', t('set.shortPart')], ['full', t('set.shortFull')]]} />
            </Field>
            <Field label={t('set.extraRate')} hint={t('set.extraHint')}>
              <NumberInput key="extraRate" value={settings.extraRate} suffix={settings.currency} onCommit={(extraRate) => saveSettings({ extraRate })} />
            </Field>
            <Field
              label={t('set.partHour')}
              hint={settings.partHour === 'full' ? t('set.partHourFullHint', { amount: f.money(settings.extraRate) }) : t('set.partHourPartHint', { amount: f.money(settings.extraRate / 2) })}
            >
              <Segmented value={settings.partHour} onChange={(partHour) => saveSettings({ partHour })} options={[['part', t('set.shortPart')], ['full', t('set.shortFull')]]} />
            </Field>
          </>
        ) : (
          <>
            <Field label={t('set.rate')}>
              <NumberInput key="rate" value={settings.rate} suffix={settings.currency} onCommit={(rate) => saveSettings({ rate })} />
            </Field>
            <Field label={t('set.otMult')} hint={t('set.otHint', { amount: f.money(settings.rate * settings.otMult) })}>
              <NumberInput value={settings.otMult} min={1} max={10} suffix="×" onCommit={(otMult) => saveSettings({ otMult })} />
            </Field>
          </>
        )}
        <Field label={t('set.dayHours')} hint={t(byDay ? 'set.dayHoursHintDay' : 'set.dayHoursHint')}>
          <NumberInput value={settings.dayHours} min={0.5} max={24} suffix={t('unit.h')} onCommit={(dayHours) => saveSettings({ dayHours })} />
        </Field>
        <Field label={t('set.dayStart')} hint={t(settings.dayStart ? 'set.dayStartHint' : 'set.dayStartOff')}>
          <TimeField value={settings.dayStart} onChange={(dayStart) => saveSettings({ dayStart })} title={t('set.dayStart')} clearable suggest="08:00" placeholder={t('set.notSet')} />
        </Field>
        {settings.dayStart && (
          <Field label={t('set.grace')} hint={t('set.graceHint', { time: f.time(addHours(settings.dayStart, settings.lateGrace / 60)) })}>
            <GraceInput minutes={settings.lateGrace} onCommit={(lateGrace) => saveSettings({ lateGrace })} />
          </Field>
        )}
        <Field label={t('set.currency')}>
          <Picker value={settings.currency} onChange={(currency) => saveSettings({ currency })} title={t('set.currency')} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </Field>
      </section>

      <section className="group">
        <h2 className="group-title">{t('set.remind')}</h2>
        <Field label={t('set.autoOut')} hint={t('set.autoOutHint')}>
          <NumberInput value={settings.autoOutHrs} min={0} max={23.99} suffix={t('unit.h')} off={t('set.off')} onCommit={(autoOutHrs) => saveSettings({ autoOutHrs })} />
        </Field>
        {/* only the Android app can post it */}
        {Capacitor.getPlatform() === 'android' && (
          <Field label={t('set.remindAt')} hint={t(settings.remindAt ? 'set.remindAtHint' : 'set.remindAtOff')}>
            <TimeField value={settings.remindAt} onChange={(remindAt) => saveSettings({ remindAt })} title={t('set.remindAt')} clearable suggest="21:00" placeholder={t('set.notSet')} />
          </Field>
        )}
      </section>

      <section className="group">
        <h2 className="group-title">{t('set.app')}</h2>
        <Field label={t('set.lang')}>
          <Segmented<Lang> value={settings.lang} onChange={(lang) => saveSettings({ lang })} options={[['en', 'English'], ['ar', 'العربية']]} />
        </Field>
        <Field label={t('set.theme')}>
          <Segmented<Theme> value={settings.theme} onChange={(theme) => saveSettings({ theme })} options={[['system', t('theme.system')], ['light', t('theme.light')], ['dark', t('theme.dark')]]} />
        </Field>
        <Field label={t('set.clock')}>
          <Segmented value={String(settings.clock)} onChange={(c) => saveSettings({ clock: c === '24' ? 24 : 12 })} options={[['12', t('set.clock12')], ['24', t('set.clock24')]]} />
        </Field>
        <Field label={t('set.weekStart')}>
          <Picker
            value={String(settings.weekStart)}
            onChange={(d) => saveSettings({ weekStart: Number(d) })}
            title={t('set.weekStart')}
            options={[0, 1, 2, 3, 4, 5, 6].map((d) => ({ value: String(d), label: dayName(d) }))}
          />
        </Field>
      </section>

      <BackupSection />

      <section className="group">
        <div className="version-row">
          <div className="version-text">
            <span className="field-label">{t('upd.version')} <span className="num">{APP_VERSION}</span></span>
            <span className="field-hint" aria-live="polite">
              {update.status === 'checking' && t('upd.checking')}
              {update.status === 'latest' && t('upd.latest')}
              {update.status === 'checkFailed' && <span className="field-error">{t('upd.checkFailed')}</span>}
              {(update.status === 'available' || update.status === 'downloading') && t('upd.available', { v: update.version })}
            </span>
            {updateError(update, t) && <span className="field-error">{updateError(update, t)}</span>}
            {updateHint(update, t) && <span className="field-hint">{updateHint(update, t)}</span>}
          </div>
          {/* the web version has nothing to install: it is the latest every time it loads */}
          {!Capacitor.isNativePlatform() ? null : update.status === 'available' || update.status === 'downloading'
            ? <UpdateAction state={update} />
            : (
              <button className="btn btn-secondary btn-small" disabled={update.status === 'checking'} onClick={() => void checkForUpdate()}>
                {t('upd.check')}
              </button>
            )}
        </div>
        <div className="backup-actions">
          <button className="btn btn-secondary" onClick={() => setNews(true)}>{t('news.title')}</button>
          <button className="btn btn-secondary" onClick={() => setGuide('setup')}>{t('guide.again')}</button>
        </div>
        <WhatsNew open={news} features={newsSince()} onClose={() => setNews(false)} />
        <dl className="about">
          <div>
            <dt>{t('about.developedBy')}</dt>
            <dd><a href={DEVELOPER_URL} target="_blank" rel="noreferrer">{DEVELOPER_HANDLE}</a></dd>
          </div>
          <div>
            <dt>{t('about.contact')}</dt>
            <dd><a className="ltr num" href={`tel:${DEVELOPER_PHONE}`}>{DEVELOPER_PHONE.replace(/^(\+\d{3})(\d{2})(\d{3})(\d{4})$/, '$1 $2 $3 $4')}</a></dd>
          </div>
        </dl>
      </section>
    </>
  )
}

/**
 * Backup and restore: the whole notebook to one file and back. All data lives on the phone, so
 * this is how it is kept safe or moved between phones. Saving is the everyday one and gets the
 * button; restoring is rare and can replace everything, so it is one line that opens Restore.tsx.
 */
function BackupSection() {
  const f = useFmt()
  const { t } = f
  const [error, setError] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [newest] = useAutoBackups()

  const save = async () => {
    setError('')
    try {
      const json = backupJson(getState(), APP_VERSION)
      await shareFile(backupName(isoDate(new Date())), textToBase64(json), 'application/json')
    } catch (e) {
      if (!/cancel|abort/i.test(String(e))) setError(t('data.saveFailed'))
    }
  }

  return (
    <section className="group">
      <h2 className="group-title">{t('data.title')}</h2>
      <p className="field-hint">{t('data.hint')}</p>
      <button className="btn btn-primary" onClick={() => void save()}>
        <DownloadSimpleIcon size={18} aria-hidden />{t('data.save')}
      </button>
      {error && <span className="field-error" role="alert">{error}</span>}
      <button className="link-row" onClick={() => setRestoring(true)}>
        <span>
          <span className="field-label">{t('data.restore')}</span>
          <span className="field-hint">{newest ? t('data.fromAuto', { at: backupTime(f, newest) }) : t('data.fromFile')}</span>
        </span>
        <CaretRightIcon size={18} className="flip" aria-hidden />
      </button>
      <RestoreSheet open={restoring} onClose={() => setRestoring(false)} />
    </section>
  )
}
