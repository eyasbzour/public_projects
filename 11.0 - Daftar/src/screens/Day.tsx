import { useState, type ReactNode } from 'react'
import { ClockCounterClockwiseIcon, PlusIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { entryMinutes, isOpen, LONG_SHIFT, minutesBetween, summarize } from '../lib/pay'
import { addHours, isoDate, nowHM } from '../lib/dates'
import { checkEntry, notYet, type Problem } from '../lib/entryRules'
import { deleteEntry, parseNum, saveEntries, useStore } from '../lib/store'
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

/** Clocking out a shift open for over a day: only the person at the phone can say when it ended. */
export function ForgottenSheet({ entry, onDone, onClose }: { entry?: Entry; onDone: () => void; onClose: () => void }) {
  const { employees } = useStore()
  const f = useFmt()
  const { t } = f
  const name = employees.find((e) => e.id === entry?.empId)?.name ?? ''
  return (
    <Sheet open={!!entry} onClose={onClose} title={t('clock.whenOut', { name })}>
      {entry && (
        <div className="stack" key={entry.id}>
          <p className="muted">{t('clock.whenOutHint', { date: f.day(entry.date), time: f.time(entry.start!) })}</p>
          <EntryForm entry={entry} date={entry.date} empId={entry.empId} titled onDone={onDone} onCancel={onClose} />
        </div>
      )}
    </Sheet>
  )
}

/** One day: everyone's time on it, and adding or changing any. */
export function DayBody({ date, empId, onSaved }: { date: string; empId?: string; onSaved?: () => void }) {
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

  // one entry per employee per day from here: only people without an entry can be added
  const isFuture = date > isoDate(new Date()) // time can't be logged before the day comes
  const canAdd = !isFuture && employees.some((e) => (!empId || e.id === empId) && !entries.some((x) => x.empId === e.id && x.date === date))
  const groups = sortByName(employees, f.locale)
    .filter((emp) => !empId || emp.id === empId)
    .flatMap((emp) => summarize(emp, entries, settings, date, date).days.map((day) => ({ emp, day })))

  return (
    <div className="stack">
      {isFuture && <p className="notice-plain">{t('day.future')}</p>}
      {groups.length === 0 && !isFuture && <p className="muted">{t('day.empty')}</p>}
      {groups.map(({ emp, day }) => (
        <section key={emp.id} className="day-group">
          <div className="day-group-head">
            <span dir="auto">{emp.name}</span>
            <span className="num">{f.hm(day.minutes)}{day.overtime > 0 && <span className="ot">+{f.hm(day.overtime)}</span>}</span>
          </div>
          {day.entries.map((e) => (
            <button key={e.id} className="entry-row" onClick={() => setEditing(e)}>
              <bdi className="num" dir={f.dir}>{e.hours != null ? f.hm(entryMinutes(e)) : e.end ? f.range(e.start!, e.end) : f.time(e.start!)}</bdi>
              {isOpen(e)
                ? <span className="live">{t('entry.open')}</span>
                : day.entries.length > 1 && <span className="num muted">{f.hm(entryMinutes(e))}</span>}
            </button>
          ))}
        </section>
      ))}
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
 * times. "Same as last time" fills in the chosen people's latest finished entry. `titled` when the
 * sheet around it already says what it is for.
 */
function EntryForm({ entry, date: firstDate, empId, pickDate, titled = pickDate, onDone, onCancel }: { entry?: Entry; date: string; empId?: string; pickDate?: boolean; titled?: boolean; onDone: () => void; onCancel: () => void }) {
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
  const [problem, setProblem] = useState<Problem | null>(null) // from the last try to save; any change clears it
  const said = (at: Problem['at']) => (problem?.at === at ? t(problem.text) : '')
  const onlyToday = dates.length === 1 && dates[0] === today
  const logged = new Set(pickDate ? entries.filter((e) => e.empId === empId).map((e) => e.date) : [])
  const count = emps.length * dates.length
  const last = entry ? undefined : entries
    .filter((e) => emps.includes(e.empId) && (e.hours != null || e.end))
    .reduce<Entry | undefined>((a, e) => (!a || e.date > a.date || (e.date === a.date && (e.updatedAt ?? '') > (a.updatedAt ?? '')) ? e : a), undefined)
  const fillLast = () => {
    if (!last) return
    setProblem(null)
    if (last.hours != null) { setMode('hours'); setHours(String(last.hours)) }
    else { setMode('times'); setStart(last.start!); setEnd(last.end!) }
  }

  /** what a start and an end come to, said in the pickers as they turn and under the fields */
  const spanNote = (a: string, b: string): PickNote | undefined => {
    if (!a) return
    if (!b) return notYet(dates, a) ? { text: t('entry.notYet'), warn: true } : undefined
    if (a === b) return { text: t('entry.sameTime'), warn: true }
    const mins = minutesBetween(a, b)
    const text = t(b < a ? 'entry.overnight' : 'entry.length', { len: f.hm(mins) })
    return mins >= LONG_SHIFT ? { text: t('entry.checkTimes', { note: text }), warn: true } : { text }
  }
  const span = end ? spanNote(start, end) : undefined

  const save = () => {
    const checked = checkEntry({ empIds: emps, dates, start, end, hours: mode === 'hours' ? parseNum(hours) : undefined }, entries, entry)
    if (!Array.isArray(checked)) return setProblem(checked)
    saveEntries(checked.map((e) => ({ ...e, id: entry?.id })))
    onDone()
  }

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); save() }}>
      {!titled && <h3 className="form-title">{entry ? t('entry.edit') : t('entry.new')}</h3>}
      {pickDate && (
        <Group label={t('pick.days')} error={said('who')} hint={dates.length > 1 ? t('pick.daysCount', { n: dates.length }) : undefined}>
          <DaysPicker value={dates} onChange={(d) => { setDates(d); setProblem(null) }} blocked={logged} max={today} />
        </Group>
      )}
      {many && (
        <Group label={t('pick.people')} error={said('who')} hint={emps.length > 0 ? t('bulk.picked', { n: emps.length }) : undefined}>
          <PeopleChecklist people={people} value={emps} onChange={(ids) => { setEmps(ids); setProblem(null) }} />
        </Group>
      )}
      {!many && !empId && (
        <Field label={t('entry.employee')}>
          <EmployeePicker value={emps[0]} onChange={(id) => { setEmps([id]); setProblem(null) }} people={people} title={t('entry.employee')} />
        </Field>
      )}
      <Segmented value={mode} onChange={(v) => { setMode(v); setProblem(null) }} options={[['times', t('entry.times')], ['hours', t('entry.hoursOnly')]]} />
      {last && (
        <button type="button" className="btn btn-secondary same-last" onClick={fillLast}>
          <ClockCounterClockwiseIcon size={18} />{t('entry.sameAsLast')}<bdi className="num muted" dir={f.dir}>{f.entry(last)}</bdi>
        </button>
      )}
      {mode === 'times' ? (
        <div className="row-2">
          <Field label={t('entry.start')} error={said('start')}>
            <TimeField value={start} onChange={(v) => { setStart(v); setProblem(null) }} title={t('entry.start')} note={(v) => spanNote(v, end)} suggest={!settings.dayStart || (onlyToday && nowHM() < settings.dayStart) ? undefined : settings.dayStart} />
          </Field>
          <Field label={t('entry.end')} error={said('end') || (span?.warn ? span.text : undefined)} hint={span?.text ?? (onlyToday && !end ? t('entry.endHint') : undefined)}>
            <TimeField value={end} onChange={(v) => { setEnd(v); setProblem(null) }} title={t('entry.end')} clearable note={(v) => spanNote(start, v)} suggest={onlyToday || !(start || settings.dayStart) ? undefined : addHours(start || settings.dayStart, settings.dayHours)} />
          </Field>
        </div>
      ) : (
        <Field label={t('entry.hours')} error={said('start')}>
          <input type="text" inputMode="decimal" value={hours} placeholder="8" onChange={(e) => { setHours(e.target.value); setProblem(null) }} />
        </Field>
      )}
      <div className="actions">
        {entry && (
          <button type="button" className="btn btn-danger" onClick={() => {
            showToast(t('toast.entryDeleted'), deleteEntry(entry.id))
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
