import { useState, type ReactNode } from 'react'
import { ClockCounterClockwiseIcon, PlusIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { entryMinutes, LONG_SHIFT, minutesBetween } from '../lib/pay'
import { addHours, isoDate, nowHM } from '../lib/dates'
import { deleteEntry, openEntry, parseNum, restoreEntries, saveEntry, useStore } from '../lib/store'
import { matchesSearch, sortByName } from '../lib/names'
import { type Employee, type Entry } from '../lib/types'
import { Field, SearchField, Segmented } from '../components/ui'
import { Sheet } from '../components/Sheet'
import { useNow } from '../components/hooks'
import { EmployeePicker } from '../components/pickers/EmployeePicker'
import { DaysPicker } from '../components/pickers/DaysPicker'
import { TimeField, type PickNote } from '../components/pickers/TimeField'
import { showToast } from '../components/toast'

export function DaySheet({ date, empId, onClose }: { date: string | null; empId?: string; onClose: () => void }) {
  const f = useFmt()
  return (
    <Sheet open={!!date} onClose={onClose} title={date ? f.date(date) : ''}>
      {date && <DayBody key={date} date={date} empId={empId} onSaved={onClose} />}
    </Sheet>
  )
}

/**
 * Adding time for one person from their page: the entry form with a date on top. It starts on the
 * latest day up to today that has nothing logged for them, which is usually the day being caught up on.
 */
export function AddEntrySheet({ empId, open, onClose }: { empId: string; open: boolean; onClose: () => void }) {
  const { entries } = useStore()
  const { t } = useFmt()
  const logged = new Set(entries.filter((e) => e.empId === empId).map((e) => e.date))
  const day = new Date()
  for (let i = 0; i < 60 && logged.has(isoDate(day)); i++) day.setDate(day.getDate() - 1)
  return (
    <Sheet open={open} onClose={onClose} title={t('day.add')}>
      {open && <EntryForm date={isoDate(day)} empId={empId} pickDate onDone={onClose} onCancel={onClose} />}
    </Sheet>
  )
}

function DayBody({ date, empId, onSaved }: { date: string; empId?: string; onSaved?: () => void }) {
  const { employees, entries, settings } = useStore()
  const f = useFmt()
  const { t } = f
  const [editing, setEditing] = useState<Entry | 'new' | null>(null)
  useNow(60_000) // a shift on the clock keeps counting

  if (editing) {
    // saving or deleting settles that entry, so the sheet closes instead of sitting on the old
    // list; Cancel changed nothing and goes back to the day's list
    return (
      <EntryForm
        entry={editing === 'new' ? undefined : editing} date={date} empId={empId}
        onDone={() => { setEditing(null); onSaved?.() }}
        onCancel={() => setEditing(null)}
      />
    )
  }

  const dayEntries = entries.filter((e) => e.date === date && (!empId || e.empId === empId))
  // one entry per employee per day from here: only people without an entry can be added
  const isFuture = date > isoDate(new Date()) // time can't be logged before the day comes
  const canAdd = !isFuture && employees.some((e) => (!empId || e.id === empId) && !entries.some((x) => x.empId === e.id && x.date === date))
  const groups = sortByName(employees, f.locale)
    .map((emp) => ({ emp, list: dayEntries.filter((e) => e.empId === emp.id).sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '')) }))
    .filter((g) => g.list.length)

  return (
    <div className="stack">
      {isFuture && <p className="notice-plain">{t('day.future')}</p>}
      {groups.length === 0 && !isFuture && <p className="muted">{t('day.empty')}</p>}
      {groups.map(({ emp, list }) => {
        const total = list.reduce((n, e) => n + entryMinutes(e), 0)
        const ot = total - Math.min(total, settings.dayHours * 60)
        return (
          <section key={emp.id} className="day-group">
            <div className="day-group-head">
              <span dir="auto">{emp.name}</span>
              <span className="num">{f.hm(total)}{ot > 0 && <span className="ot">+{f.hm(ot)}</span>}</span>
            </div>
            {list.map((e) => (
              <button key={e.id} className="entry-row" onClick={() => setEditing(e)}>
                <bdi className="num" dir={f.dir}>{e.hours != null ? f.hm(entryMinutes(e)) : e.end ? f.range(e.start!, e.end) : f.time(e.start!)}</bdi>
                {e.start && !e.end && e.hours == null
                  ? <span className="live">{t('entry.open')}</span>
                  : list.length > 1 && <span className="num muted">{f.hm(entryMinutes(e))}</span>}
              </button>
            ))}
          </section>
        )
      })}
      {canAdd && (
        <button className="btn btn-secondary" onClick={() => setEditing('new')}><PlusIcon size={18} />{t('day.add')}</button>
      )}
    </div>
  )
}

/** Tick everyone a new entry is for, found by name or phone; "All" ticks everyone shown. */
function PeopleChecklist({ people, value, onChange }: { people: Employee[]; value: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useFmt()
  const [q, setQ] = useState('')
  const shown = q ? people.filter((e) => matchesSearch(e, q)) : people
  const allOn = shown.length > 0 && shown.every((e) => value.includes(e.id))
  const set = (ids: string[], on: boolean) => onChange(on ? [...new Set([...value, ...ids])] : value.filter((id) => !ids.includes(id)))
  return (
    <div className="people-pick">
      {people.length > 1 && <SearchField value={q} onChange={setQ} placeholder={t('emp.search')} />}
      <ul className="list">
        {shown.length > 1 && (
          <li className="check-all-row"><label className="check-row check-all"><input type="checkbox" checked={allOn} onChange={(e) => set(shown.map((x) => x.id), e.target.checked)} />{t('cal.all')}</label></li>
        )}
        {shown.map((e) => (
          <li key={e.id}>
            <label className="check-row"><input type="checkbox" checked={value.includes(e.id)} onChange={(x) => set([e.id], x.target.checked)} /><span dir="auto">{e.name}</span></label>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A label, the control and its error, for a group of buttons or boxes (a <label> would click the first one). */
function Group({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}

/**
 * A new entry, or an edit of one. A new entry from a day can go to several people at once (ticked
 * in a list), and one from a person's page (`pickDate`) on several days at once, all with the same
 * times. "Same as last time" fills in the chosen people's latest finished entry.
 */
function EntryForm({ entry, date: firstDate, empId, pickDate, onDone, onCancel }: { entry?: Entry; date: string; empId?: string; pickDate?: boolean; onDone: () => void; onCancel: () => void }) {
  const { employees, entries, settings } = useStore()
  const f = useFmt()
  const { t, locale } = f
  const today = isoDate(new Date())
  // employees who already have an entry on this day (other than the one being edited)
  const taken = new Set(entries.filter((x) => x.date === firstDate && x.id !== entry?.id).map((x) => x.empId))
  const people = sortByName(employees, locale).filter((e) => !taken.has(e.id) || e.id === entry?.empId)
  const many = !entry && !empId
  const [emps, setEmps] = useState<string[]>(entry ? [entry.empId] : empId ? [empId] : [])
  const [dates, setDates] = useState([firstDate])
  const [mode, setMode] = useState<'times' | 'hours'>(entry?.hours != null ? 'hours' : 'times')
  const [start, setStart] = useState(entry?.start ?? '')
  const [end, setEnd] = useState(entry?.end ?? '')
  const [hours, setHours] = useState(entry?.hours?.toString() ?? '')
  const [error, setError] = useState('')
  const [endError, setEndError] = useState('')
  const [pickError, setPickError] = useState('')
  const onlyToday = dates.length === 1 && dates[0] === today
  const logged = new Set(pickDate ? entries.filter((e) => e.empId === empId).map((e) => e.date) : [])
  const count = emps.length * dates.length
  const last = entry ? undefined : entries
    .filter((e) => emps.includes(e.empId) && (e.hours != null || e.end))
    .reduce<Entry | undefined>((a, e) => (!a || e.date > a.date || (e.date === a.date && (e.updatedAt ?? '') > (a.updatedAt ?? '')) ? e : a), undefined)
  const clearErrors = () => { setError(''); setEndError(''); setPickError('') }
  const fillLast = () => {
    if (!last) return
    clearErrors()
    if (last.hours != null) { setMode('hours'); setHours(String(last.hours)) }
    else { setMode('times'); setStart(last.start!); setEnd(last.end!) }
  }

  // a start with no end is a shift running now, so it can't be later than now
  const notYet = (a: string) => onlyToday && a > nowHM()
  /** what a start and an end come to, said in the pickers as they turn and under the fields */
  const spanNote = (a: string, b: string): PickNote | undefined => {
    if (!a) return
    if (!b) return notYet(a) ? { text: t('entry.notYet'), warn: true } : undefined
    if (a === b) return { text: t('entry.sameTime'), warn: true }
    const mins = minutesBetween(a, b)
    const text = t(b < a ? 'entry.overnight' : 'entry.length', { len: f.hm(mins) })
    return mins >= LONG_SHIFT ? { text: t('entry.checkTimes', { note: text }), warn: true } : { text }
  }
  const span = end ? spanNote(start, end) : undefined

  const save = () => {
    if (!emps.length) return setPickError(t('pick.noPeople'))
    if (!dates.length) return setPickError(t('pick.noDays'))
    if (dates.some((d) => d > today)) return setError(t('day.future'))
    if (!pickDate && emps.some((id) => taken.has(id) && id !== entry?.empId)) return setError(t('entry.duplicate'))
    let times: Pick<Entry, 'start' | 'end' | 'hours'>
    if (mode === 'times') {
      if (!start) return setError(t('entry.invalid'))
      if (end && end === start) return setEndError(t('entry.sameTime'))
      // an entry without an end means "on shift now": only for today, and one per person
      if (!end) {
        if (!onlyToday) return setEndError(t('entry.endRequired'))
        if (notYet(start)) return setError(t('entry.notYet'))
        const others = entries.filter((e) => e.id !== entry?.id)
        if (emps.some((id) => openEntry(others, id))) return setEndError(t(emps.length > 1 ? 'entry.alreadyOpenSome' : 'entry.alreadyOpen'))
      }
      times = { start, end: end || undefined }
    } else {
      const h = parseNum(hours)
      if (!(h > 0 && h <= 24)) return setError(t('entry.invalid'))
      times = { hours: h }
    }
    for (const date of dates) for (const id of emps) saveEntry({ id: entry?.id, empId: id, date, ...times })
    onDone()
  }

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); save() }}>
      {/* the add sheet already says what this is in its title */}
      {!pickDate && <h3 className="form-title">{entry ? t('entry.edit') : t('entry.new')}</h3>}
      {pickDate && (
        <Group label={t('pick.days')} error={pickError} hint={dates.length > 1 ? t('pick.daysCount', { n: dates.length }) : undefined}>
          <DaysPicker value={dates} onChange={(d) => { setDates(d); clearErrors() }} blocked={logged} max={today} />
        </Group>
      )}
      {many && (
        <Group label={t('pick.people')} error={pickError} hint={emps.length > 0 ? t('bulk.picked', { n: emps.length }) : undefined}>
          <PeopleChecklist people={people} value={emps} onChange={(ids) => { setEmps(ids); clearErrors() }} />
        </Group>
      )}
      {!many && !empId && (
        <Field label={t('entry.employee')}>
          <EmployeePicker value={emps[0]} onChange={(id) => { setEmps([id]); setEndError('') }} people={people} title={t('entry.employee')} />
        </Field>
      )}
      <Segmented value={mode} onChange={(v) => { setMode(v); setError(''); setEndError('') }} options={[['times', t('entry.times')], ['hours', t('entry.hoursOnly')]]} />
      {last && (
        <button type="button" className="btn btn-secondary same-last" onClick={fillLast}>
          <ClockCounterClockwiseIcon size={18} />{t('entry.sameAsLast')}<bdi className="num muted" dir={f.dir}>{f.entry(last)}</bdi>
        </button>
      )}
      {mode === 'times' ? (
        <div className="row-2">
          <Field label={t('entry.start')} error={error}>
            <TimeField value={start} onChange={(v) => { setStart(v); setError('') }} title={t('entry.start')} note={(v) => spanNote(v, end)} suggest={!settings.dayStart || (onlyToday && nowHM() < settings.dayStart) ? undefined : settings.dayStart} />
          </Field>
          <Field label={t('entry.end')} error={endError || (span?.warn ? span.text : undefined)} hint={span?.text ?? (onlyToday && !end ? t('entry.endHint') : undefined)}>
            <TimeField value={end} onChange={(v) => { setEnd(v); setEndError('') }} title={t('entry.end')} clearable note={(v) => spanNote(start, v)} suggest={onlyToday || !(start || settings.dayStart) ? undefined : addHours(start || settings.dayStart, settings.dayHours)} />
          </Field>
        </div>
      ) : (
        <Field label={t('entry.hours')} error={error}>
          <input type="text" inputMode="decimal" value={hours} placeholder="8" onChange={(e) => { setHours(e.target.value); setError('') }} />
        </Field>
      )}
      <div className="actions">
        {entry && (
          <button type="button" className="btn btn-danger" onClick={() => {
            const paidMarks = deleteEntry(entry.id)
            showToast(t('toast.entryDeleted'), () => restoreEntries([entry], paidMarks))
            onDone()
          }}>{t('common.delete')}</button>
        )}
        <span className="spacer" />
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn-primary">{count > 1 ? t('entry.saveN', { n: count }) : t('common.save')}</button>
      </div>
    </form>
  )
}
