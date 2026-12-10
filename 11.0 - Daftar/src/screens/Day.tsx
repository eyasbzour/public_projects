import { useState } from 'react'
import { PlusIcon } from '@phosphor-icons/react'
import { useFmt } from '../i18n'
import { entryMinutes } from '../pay'
import { addHours, deleteEntry, isoDate, nowHM, openEntry, parseNum, restoreEntries, saveEntry, sortByName, useStore, type Entry } from '../store'
import { Field, Segmented, Sheet, useNow } from '../ui'
import { EmployeePicker } from '../EmployeePicker'
import { TimeField } from '../TimeField'
import { showToast } from '../toast'

export function DaySheet({ date, empId, onClose }: { date: string | null; empId?: string; onClose: () => void }) {
  const f = useFmt()
  return (
    <Sheet open={!!date} onClose={onClose} title={date ? f.date(date) : ''}>
      {date && <DayBody key={date} date={date} empId={empId} onSaved={onClose} />}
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

function EntryForm({ entry, date, empId, onDone, onCancel }: { entry?: Entry; date: string; empId?: string; onDone: () => void; onCancel: () => void }) {
  const { employees, entries, settings } = useStore()
  const { t, locale } = useFmt()
  // employees who already have an entry on this day (other than the one being edited)
  const taken = new Set(entries.filter((x) => x.date === date && x.id !== entry?.id).map((x) => x.empId))
  const people = sortByName(employees, locale).filter((e) => !taken.has(e.id) || e.id === entry?.empId)
  const [emp, setEmp] = useState(entry?.empId ?? empId ?? people[0]?.id ?? '')
  const [mode, setMode] = useState<'times' | 'hours'>(entry?.hours != null ? 'hours' : 'times')
  const [start, setStart] = useState(entry?.start ?? '')
  const [end, setEnd] = useState(entry?.end ?? '')
  const [hours, setHours] = useState(entry?.hours?.toString() ?? '')
  const [error, setError] = useState('')
  const [endError, setEndError] = useState('')
  const isToday = date === isoDate(new Date())

  const save = () => {
    if (date > isoDate(new Date())) return setError(t('day.future'))
    if (taken.has(emp) && emp !== entry?.empId) return setError(t('entry.duplicate'))
    if (mode === 'times') {
      if (!start) return setError(t('entry.invalid'))
      if (end && end === start) return setEndError(t('entry.sameTime'))
      // an entry without an end means "on shift now": only for today, and one per person
      if (!end) {
        const other = openEntry(entries.filter((e) => e.id !== entry?.id), emp)
        if (!isToday) return setEndError(t('entry.endRequired'))
        if (other) return setEndError(t('entry.alreadyOpen'))
      }
      saveEntry({ id: entry?.id, empId: emp, date, start, end: end || undefined })
    } else {
      const h = parseNum(hours)
      if (!(h > 0 && h <= 24)) return setError(t('entry.invalid'))
      saveEntry({ id: entry?.id, empId: emp, date, hours: h })
    }
    onDone()
  }

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); save() }}>
      <h3 className="form-title">{entry ? t('entry.edit') : t('entry.new')}</h3>
      {!empId && (
        <Field label={t('entry.employee')}>
          <EmployeePicker value={emp} onChange={(id) => { setEmp(id); setEndError('') }} people={people} title={t('entry.employee')} />
        </Field>
      )}
      <Segmented value={mode} onChange={(v) => { setMode(v); setError(''); setEndError('') }} options={[['times', t('entry.times')], ['hours', t('entry.hoursOnly')]]} />
      {mode === 'times' ? (
        <div className="row-2">
          <Field label={t('entry.start')} error={error}>
            <TimeField value={start} onChange={(v) => { setStart(v); setError('') }} title={t('entry.start')} suggest={!settings.dayStart || (isToday && nowHM() < settings.dayStart) ? undefined : settings.dayStart} />
          </Field>
          <Field label={t('entry.end')} error={endError} hint={start && end && end < start ? t('entry.overnight') : isToday ? t('entry.endHint') : undefined}>
            <TimeField value={end} onChange={(v) => { setEnd(v); setEndError('') }} title={t('entry.end')} clearable suggest={isToday || !(start || settings.dayStart) ? undefined : addHours(start || settings.dayStart, settings.dayHours)} />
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
        <button type="submit" className="btn btn-primary">{t('common.save')}</button>
      </div>
    </form>
  )
}
