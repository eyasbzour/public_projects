import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, CheckCircleIcon, CircleDashedIcon, CircleIcon, ExportIcon, FileCsvIcon, FilePdfIcon, FileXlsIcon, PencilSimpleIcon, PlusIcon, ShareNetworkIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { defaultRate, ownRate, perKey, rateOf, summarize, type DayRow } from '../lib/pay'
import type { Period } from '../lib/export'
import { deleteEmployee, getState, saveSettings, restoreEmployee, markPaid, numText, parseNum, saveEmployee, useStore } from '../lib/store'
import { type EmpSort, type Employee } from '../lib/types'
import { matchesSearch, sortByName } from '../lib/names'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { Empty, Field, PickBox, SearchField, Segmented, SelectToggle } from '../components/ui'
import { PeriodPicker, periodWords, usePeriod } from '../components/PeriodPicker'
import { useBack, useNow } from '../components/hooks'
import { PencilRing } from '../components/Guide'
import { guidePerson, useGuide } from '../lib/guide'
import { Picker } from '../components/pickers/Picker'
import { AddEntrySheet, DaySheet } from './Day'
import { showToast } from '../components/toast'

export function Employees({ openId, setOpenId }: { openId: string | null; setOpenId: (id: string | null) => void }) {
  const { employees } = useStore()
  const open = employees.find((e) => e.id === openId)
  return open ? <EmployeeDetail emp={open} onBack={() => setOpenId(null)} /> : <EmployeeList onOpen={setOpenId} />
}

function EmployeeList({ onOpen }: { onOpen: (id: string) => void }) {
  const { employees, entries, settings, paid } = useStore()
  useNow(60_000) // shifts on the clock keep counting
  const f = useFmt()
  const { t } = f
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [exporting, setExporting] = useState(false)
  const guide = useGuide()
  const guided = guide === 'see' ? guidePerson(sortByName(employees, f.locale), entries) : undefined
  const [newId, setNewId] = useState<string | null>(null)
  // ticking people to pay, unpay, edit or delete several at once; null while not choosing
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const [ask, setAsk] = useState<'pay' | 'unpay' | 'delete' | null>(null)
  const [asking, setAsking] = useState(false)
  // Pay settles everything owed unless asked for one period only
  const [scope, setScope] = useState<'owed' | 'period'>('owed')
  const [editQueue, setEditQueue] = useState<string[]>([]) // edited one after another, Save or Cancel moving on
  const [editTotal, setEditTotal] = useState(0)

  // the figures follow the period last picked on a person's page, Export all or Pay
  const period = usePeriod()
  const { from, to } = period.period
  const when = periodWords(period, f)
  const sums = new Map(employees.map((e) => [e.id, summarize(e, entries, settings, from, to)]))
  // when each person last worked: "date start", a running shift counting as now
  const last = new Map<string, string>()
  for (const e of entries) {
    const at = `${e.date} ${e.start && !e.end && e.hours == null ? '~' : e.start ?? ''}`
    if (at > (last.get(e.empId) ?? '')) last.set(e.empId, at)
  }
  const sort = settings.empSort
  const byName = sortByName(employees, f.locale) // ties keep name order: sort() is stable
  const ordered = sort === 'pay' ? byName.sort((a, b) => sums.get(b.id)!.pay - sums.get(a.id)!.pay)
    : sort === 'recent' ? byName.sort((a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? ''))
    : byName
  const shown = ordered.filter((e) => matchesSearch(e, q))

  // The ticked people's days: what Pay would settle (unpaid, or paid before the hours changed; not
  // a shift still on the clock) and what Unpay would clear. Pay looks at every date unless asked
  // for one period; Unpay only ever clears a period's marks.
  const chosen = employees.filter((e) => picked?.has(e.id))
  const daysIn = (a: string, b: string) => chosen.flatMap((e) => summarize(e, entries, settings, a, b, paid).days.map((d) => ({ e, d })))
  const owes = (d: DayRow) => !d.open && (!d.paid || d.changed)
  const owed = (d: DayRow) => d.pay - (d.changed ? d.paidAmount : 0)
  const periodDays = asking ? daysIn(from, to) : []
  const allOwed = asking && ask === 'pay' ? daysIn('0000-01-01', '9999-12-31').filter(({ d }) => owes(d)) : []
  const periodOwed = periodDays.filter(({ d }) => owes(d))
  const toPay = scope === 'owed' ? allOwed : periodOwed
  const toUnpay = periodDays.filter(({ d }) => d.paid)
  // owed on days the period leaves out, said under the question so they are not missed
  const outside = scope === 'period' ? allOwed.length - periodOwed.length : 0
  const outsideAmount = allOwed.reduce((n, { d }) => n + owed(d), 0) - periodOwed.reduce((n, { d }) => n + owed(d), 0)
  const askFor = (kind: 'pay' | 'unpay' | 'delete') => {
    setAsk(kind)
    if (kind === 'pay') setScope('owed')
    setAsking(true)
  }
  const confirmed = () => {
    // each day's mark as it was, for Undo: none, or the amount paid before the hours changed
    const settle = (days: typeof toPay, mark: (d: DayRow) => number | null, done: string) => {
      const before = days.map(({ e, d }) => [e.id, d.date, d.paid ? d.paidAmount : null] as const)
      days.forEach(({ e, d }) => markPaid(e.id, d.date, mark(d)))
      showToast(done, () => before.forEach(([id, date, amount]) => markPaid(id, date, amount)))
    }
    if (ask === 'pay') settle(toPay, (d) => d.pay, t('bulk.paidDone', { days: daysN(toPay.length) }))
    if (ask === 'unpay') settle(toUnpay, () => null, t('bulk.unpaidDone', { days: daysN(toUnpay.length) }))
    if (ask === 'delete') {
      const removed = chosen.map((e) => deleteEmployee(e.id)).filter((r) => r != null)
      showToast(t('bulk.deleted', { n: removed.length }), () => removed.forEach(restoreEmployee))
    }
    setPicked(null)
  }
  const pick = (ids: string[], on: boolean) => setPicked((p) => { const next = new Set(p); for (const id of ids) if (on) next.add(id); else next.delete(id); return next })
  useBack(picked != null, () => setPicked(null))
  const picking = picked ? ' is-picking' : ''
  const peopleN = (n: number) => (n === 1 ? t('emp.count1') : t('emp.count', { n }))
  // counts inside a sentence: Arabic words one, two, 3 to 10 and 11 up differently
  const daysN = (n: number) => t(n === 1 ? 'n.day1' : n === 2 ? 'n.day2' : n <= 10 ? 'n.daysFew' : 'n.daysMany', { n })
  const whoN = (n: number) => t(n === 1 ? 'n.who1' : n === 2 ? 'n.who2' : n <= 10 ? 'n.whoFew' : 'n.whoMany', { n })
  // Pay and Unpay ask with what they cover on top, the question following it as it changes
  const settles = ask === 'pay' ? toPay : toUnpay
  const question = !settles.length ? t(ask === 'unpay' ? 'bulk.nothingPaid' : scope === 'owed' ? 'bulk.nothingOwed' : 'bulk.nothingToPay')
    : ask === 'pay' ? t('bulk.payQ', { days: daysN(toPay.length), people: whoN(new Set(toPay.map((x) => x.e.id)).size), amount: f.money(toPay.reduce((n, { d }) => n + owed(d), 0)) })
    : t('bulk.unpayQ', { days: daysN(toUnpay.length), people: whoN(new Set(toUnpay.map((x) => x.e.id)).size) })

  // A new person lands somewhere in the alphabetical list, so keep the list in place and point
  // at the row instead. A search filter would hide it, so clear the search.
  const created = (id: string) => {
    setQ('')
    setNewId(id)
  }
  useEffect(() => {
    if (!newId) return
    document.getElementById(`emp-${newId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    const timer = setTimeout(() => setNewId(null), 1800) // the glow in index.css is gone by 1650ms
    return () => clearTimeout(timer)
  }, [newId])

  return (
    <>
      <header className="top">
        <h1>{t('nav.employees')}</h1>
        <div className="top-actions">
          {employees.length > 0 && (
            <button className="btn btn-secondary btn-small" onClick={() => setExporting(true)}><ExportIcon size={18} />{t('emp.exportAll')}</button>
          )}
          <button className="icon-btn icon-btn-accent" aria-label={t('emp.add')} onClick={() => setAdding(true)}><PlusIcon size={20} weight="bold" />{guide === 'add' && employees.length > 0 && <PencilRing pad={3} />}</button>
        </div>
      </header>

      {employees.length === 0 ? (
        <Empty
          title={t('emp.none')}
          hint={t('emp.noneHint')}
          action={<button className="btn btn-primary" onClick={() => setAdding(true)}><PlusIcon size={18} />{t('emp.add')}{guide === 'add' && <PencilRing />}</button>}
        />
      ) : (
        <>
          <div className="sticky-search"><SearchField value={q} onChange={setQ} placeholder={t('emp.search')} /></div>
          {/* with a few people, a quiet line over the list: how many, and a sort that stays as chosen */}
          {employees.length >= 2 && shown.length > 0 && (
            <div className={`list-head${picking}`}>
              <div className="list-head-swap">
                <div className="when-picking">
                  {/* All ticks the people the search shows, or clears them once all are ticked */}
                  {shown.length > 1 && (
                    <label className="pick-all">
                      <input type="checkbox" checked={shown.every((e) => picked?.has(e.id))} onChange={(x) => pick(shown.map((e) => e.id), x.target.checked)} />
                      {t('pick.all')}
                    </label>
                  )}
                  <span>{t('bulk.picked', { n: picked?.size ?? 0 })}</span>
                </div>
                {employees.length >= 3 && (
                  <div className="when-not">
                    <span>{peopleN(shown.length)}</span>
                    <span className="spacer" />
                    <Picker className="picker-sort" value={sort} onChange={(v) => saveSettings({ empSort: v as EmpSort })} title={t('emp.sort')}
                      options={[{ value: 'name', label: t('emp.sortName') }, { value: 'pay', label: t('emp.sortPay') }, { value: 'recent', label: t('emp.sortRecent') }]} />
                  </div>
                )}
              </div>
              <SelectToggle picking={picked != null} onClick={() => setPicked(picked ? null : new Set())} />
            </div>
          )}
          {/* most pay in which period: chosen right here, where the order depends on it */}
          {sort === 'pay' && employees.length >= 3 && shown.length > 0 && <PeriodPicker state={period} />}
          {shown.length === 0 && <p className="muted pad">{t('emp.noMatch', { q })}</p>}
          {shown.length > 0 && <ul className={`list${picking}`}>
            {shown.map((e, i) => {
              const r = sums.get(e.id)!
              return (
                <li key={e.id} id={`emp-${e.id}`} className={e.id === newId ? 'is-new' : undefined}>
                  <PickBox label={`${e.name}, ${f.money(r.pay)}, ${f.hm(r.minutes)} ${when}`} checked={picked?.has(e.id) ?? false} onChange={(on) => pick([e.id], on)} />
                  <button className="emp-row" inert={picked != null} onClick={() => onOpen(e.id)}>
                    <span className="emp-main">
                      <span className="emp-name" dir="auto">{e.name}</span>
                      <span className="emp-sub">
                        {t(perKey(settings), { rate: f.money(rateOf(e, settings)) })}
                        {ownRate(e, settings) != null && <span className="tag">{t('emp.ownRate')}</span>}
                      </span>
                    </span>
                    <span className="emp-figs num">
                      <span>{f.money(r.pay)}</span>
                      <span className="muted">{f.hm(r.minutes)} {when}</span>
                    </span>
                    {e === guided && <PencilRing pad={-6} />}
                  </button>
                  {e.id === newId && <RowTrace first={i === 0} last={i === shown.length - 1} />}
                </li>
              )
            })}
          </ul>}
        </>
      )}

      <div className={`pick-bar${picked ? ' is-on' : ''}`}>
        {picked && (picked.size === 0 ? <span className="muted">{t('bulk.hint')}</span> : (
            <>
              <button className="btn btn-primary" onClick={() => askFor('pay')}>{t('bulk.pay')}</button>
              <button className="btn btn-secondary" onClick={() => askFor('unpay')}>{t('bulk.unpay')}</button>
              <button className="btn btn-secondary" onClick={() => { const ids = chosen.map((e) => e.id); setEditTotal(ids.length); setEditQueue(ids); setPicked(null) }}>{t('common.edit')}</button>
              <button className="btn btn-danger" onClick={() => askFor('delete')}>{t('common.delete')}</button>
            </>
          ))}
      </div>
      <ConfirmSheet
        open={asking && ask === 'delete'}
        title={t('emp.delete')}
        message={t('bulk.deleteQ', { people: whoN(chosen.length) })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={confirmed}
        onClose={() => setAsking(false)}
      />
      <Sheet open={asking && ask !== 'delete'} onClose={() => setAsking(false)} title={ask === 'pay' ? t('pay.markPaid') : t('pay.markUnpaid')}>
        <div className="stack">
          {ask === 'pay' && (
            <Segmented label={t('bulk.payWhat')} value={scope} onChange={setScope}
              options={[['owed', t('bulk.allOwed')], ['period', t('bulk.byPeriod')]]} />
          )}
          {(ask === 'unpay' || scope === 'period') && <PeriodPicker state={period} />}
          <p className="confirm-text">{question}</p>
          {outside > 0 && <p className="muted">{t('bulk.owedOutside', { days: daysN(outside), amount: f.money(outsideAmount) })}</p>}
          <div className="actions">
            <span className="spacer" />
            <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)}>{t('common.cancel')}</button>
            <button type="button" className="btn btn-primary" disabled={!settles.length} onClick={() => { confirmed(); setAsking(false) }}>{ask === 'pay' ? t('bulk.pay') : t('bulk.unpay')}</button>
          </div>
        </div>
      </Sheet>
      <EmployeeForm
        open={editQueue.length > 0}
        emp={employees.find((e) => e.id === editQueue[0])}
        title={editTotal > 1 ? t('bulk.editStep', { i: editTotal - editQueue.length + 1, n: editTotal }) : undefined}
        step={{ onNext: () => setEditQueue((q) => q.slice(1)), last: editQueue.length <= 1 }}
        onClose={() => setEditQueue([])}
      />
      <EmployeeForm open={adding} onClose={() => setAdding(false)} onCreated={created} />
      <ExportAllSheet open={exporting} onClose={() => setExporting(false)} />
    </>
  )
}

/**
 * The line that runs once round a person just added, on the row's own border: the list's rounded
 * corners where the row is first or last, square ones where it meets its neighbours.
 */
function RowTrace({ first, last }: { first: boolean; last: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  const [d, setD] = useState('')
  useLayoutEffect(() => {
    const svg = ref.current!
    const row = svg.parentElement!
    const size = new ResizeObserver(() => {
      const { width: w, height: h } = svg.getBoundingClientRect()
      const r = parseFloat(getComputedStyle(row.parentElement!).borderTopLeftRadius) - 0.5 // the middle of the 1px border
      const top = first ? r : 0
      const end = last ? r : 0
      // starts a little in from the corner and ends 1px past the start, so no gap shows where they meet
      setD(`M${r} 0H${w - top}a${top} ${top} 0 0 1 ${top} ${top}V${h - end}a${end} ${end} 0 0 1 ${-end} ${end}H${end}a${end} ${end} 0 0 1 ${-end} ${-end}V${top}a${top} ${top} 0 0 1 ${top} ${-top}H${r + 1}`)
    })
    size.observe(row)
    return () => size.disconnect()
  }, [first, last])
  return <svg ref={ref} className="row-trace" aria-hidden="true"><path d={d} pathLength={100} /></svg>
}

/** What the paid check is about to do: settle a day, clear its mark, or settle a changed day at its new pay. */
type PayQuestion = { kind: 'pay' | 'unpay' | 'again'; date: string; now: number; was: number }

function EmployeeDetail({ emp, onBack }: { emp: Employee; onBack: () => void }) {
  const { entries, settings, paid } = useStore()
  useNow(60_000) // shifts on the clock keep counting
  const f = useFmt()
  const { t } = f
  const period = usePeriod()
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // Marking and un-marking both change what the books say, so both ask first. The question is kept
  // apart from whether its sheet is open, so the text stays put while the sheet slides away.
  const [ask, setAsk] = useState<PayQuestion | null>(null)
  const [asking, setAsking] = useState(false)
  const r = summarize(emp, entries, settings, period.period.from, period.period.to, paid)
  const question = (d: DayRow) => {
    setAsk(d.changed ? { kind: 'again', date: d.date, now: d.pay, was: d.paidAmount } : { kind: d.paid ? 'unpay' : 'pay', date: d.date, now: d.pay, was: d.paidAmount })
    setAsking(true)
  }

  return (
    <>
      <header className="top">
        <button className="icon-btn" aria-label={t('common.back')} onClick={onBack}><ArrowLeftIcon size={20} className="flip" /></button>
        <div className="top-title">
          <h1 dir="auto">{emp.name}</h1>
          <p className="muted num">
            {t(perKey(settings), { rate: f.money(r.rate) })}
            {ownRate(emp, settings) != null && <span className="tag">{t('emp.ownRate')}</span>}
            {emp.phone && <> <a className="ltr" href={`tel:${emp.phone}`}>{emp.phone}</a></>}
          </p>
        </div>
        <button className="icon-btn" aria-label={t('common.edit')} onClick={() => setEditing(true)}><PencilSimpleIcon size={20} /></button>
      </header>

      <PeriodPicker state={period} />

      <dl className="ledger ledger-4">
        <div><dt>{t('sum.hours')}</dt><dd className="num">{f.hm(r.minutes)}</dd></div>
        <div><dt>{t('sum.overtime')}</dt><dd className="num">{f.hm(r.overtime)}</dd></div>
        <div><dt>{t('sum.paid')}</dt><dd className="num">{f.money(r.paid)}</dd></div>
        <div className="ledger-pay"><dt>{t('sum.remaining')}</dt><dd className="num">{f.money(r.remaining)}</dd></div>
      </dl>

      <div className="row-2">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><PlusIcon size={18} />{t('day.add')}</button>
        <ExportButton emps={[emp]} period={period.period} />
      </div>

      {r.days.length === 0 ? (
        <p className="muted pad">{t('sum.noDays')}</p>
      ) : (
        <>
        {/* names the checkbox column; until the first day is ever marked paid, also says what it is for */}
        <div className="days-head" aria-hidden>
          <span className="days-head-hint">{paid.length === 0 && t('pay.columnHint')}</span>
          <span className="days-head-paid">{t('sum.paid')}</span>
        </div>
        <ul className="list days">
          {r.days.map((d) => (
            <li key={d.date} className="day-line">
              <button className="day-row" onClick={() => setDay(d.date)}>
                <span className="day-date">{f.day(d.date)}</span>
                <span className="day-times num muted">
                  {/* each in its own <bdi>, in the reading direction: an Arabic range starts on the right */}
                  {d.entries.map((e, i) => <Fragment key={e.id}>{i > 0 && '  '}<bdi dir={f.dir}>{f.entry(e)}</bdi></Fragment>)}
                </span>
                <span className="day-figs num">
                  {d.minutes === 0 ? <span className="live">{t('entry.open')}</span> : <span>{f.hm(d.minutes)}</span>}
                  {d.overtime > 0 && <span className="ot">+{f.hm(d.overtime)}</span>}
                  {/* paid, then the hours changed: say by how much, which way */}
                  {d.changed && (
                    <span className="paid-changed">
                      {d.pay > d.paidAmount ? t('pay.owedMore', { amount: f.money(d.pay - d.paidAmount) }) : t('pay.overpaid', { amount: f.money(d.paidAmount - d.pay) })}
                    </span>
                  )}
                </span>
              </button>
              {/* a shift still on the clock has pay that is still growing, so it can't be settled yet */}
              <button
                className={`day-paid${d.paid ? ' is-paid' : ''}${d.changed ? ' is-changed' : ''}`}
                aria-pressed={d.paid}
                aria-label={d.changed ? t('pay.markAgain') : d.paid ? t('pay.markUnpaid') : d.open ? t('pay.openShift') : t('pay.markPaid')}
                title={!d.paid && d.open ? t('pay.openShift') : undefined}
                disabled={!d.paid && d.open}
                onClick={() => question(d)}
              >
                {/* a round checkbox: empty is owed, filled is paid; a warning when the pay moved after paying */}
                {d.changed ? <WarningCircleIcon size={24} weight="fill" />
                  : d.paid ? <CheckCircleIcon size={24} weight="fill" />
                  : d.open ? <CircleDashedIcon size={24} />
                  : <CircleIcon size={24} />}
              </button>
            </li>
          ))}
        </ul>
        </>
      )}

      <EmployeeForm open={editing} emp={emp} onClose={() => setEditing(false)} onDeleted={onBack} />
      <DaySheet date={day} empId={emp.id} onClose={() => setDay(null)} />
      <AddEntrySheet empId={emp.id} open={adding} onClose={() => setAdding(false)} />
      <ConfirmSheet
        open={asking}
        title={ask?.kind === 'unpay' ? t('pay.markUnpaid') : t('pay.markPaid')}
        message={!ask ? '' : t(ask.kind === 'pay' ? 'pay.confirm' : ask.kind === 'unpay' ? 'pay.confirmUnpaid' : 'pay.confirmAgain', {
          date: f.day(ask.date), now: f.money(ask.now), was: f.money(ask.was),
        })}
        confirmLabel={ask?.kind === 'unpay' ? t('pay.markUnpaid') : t('pay.markPaid')}
        onConfirm={() => ask && markPaid(emp.id, ask.date, ask.kind === 'unpay' ? null : ask.now)}
        onClose={() => setAsking(false)}
      />
    </>
  )
}

const FORMATS = [
  { kind: 'xlsx', Icon: FileXlsIcon, label: 'export.excel', hint: 'export.excelHint' },
  { kind: 'pdf', Icon: FilePdfIcon, label: 'export.pdf', hint: 'export.pdfHint' },
  { kind: 'csv', Icon: FileCsvIcon, label: 'export.csv', hint: 'export.csvHint' },
  { kind: 'text', Icon: ShareNetworkIcon, label: 'export.text', hint: 'export.textHint' },
] as const
type Format = (typeof FORMATS)[number]['kind']

/** The export formats as a list; tapping one builds the file and opens the share sheet. */
function ExportFormats({ emps, period }: { emps: Employee[]; period: Period }) {
  const { t } = useFmt()
  const [busy, setBusy] = useState<Format | null>(null)
  const [error, setError] = useState(false)
  const run = async (kind: Format) => {
    setBusy(kind)
    setError(false)
    try {
      const x = await import('../lib/export')
      const go = { xlsx: x.exportExcel, pdf: x.exportPdf, csv: x.exportCsv, text: x.shareText }[kind]
      await go(emps, getState(), period)
    } catch (e) {
      // the user dismissing the share sheet is not a failure
      if (!/cancel|abort/i.test(String(e))) setError(true)
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="export">
      <ul className="format-list">
        {FORMATS.map(({ kind, Icon, label, hint }) => (
          <li key={kind}>
            <button type="button" className="format-row" disabled={!!busy} aria-busy={busy === kind} onClick={() => run(kind)}>
              <Icon size={24} aria-hidden />
              <span className="format-text">
                <span className="format-label">{t(label)}</span>
                <span className="format-hint">{t(hint)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="field-error">{t('export.failed')}</p>}
    </div>
  )
}

/** One Export button that opens the formats in a sheet. */
function ExportButton({ emps, period }: { emps: Employee[]; period: Period }) {
  const { t } = useFmt()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="btn btn-secondary export-btn" onClick={() => setOpen(true)}><ExportIcon size={18} />{t('export.title')}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('export.title')}>
        <ExportFormats emps={emps} period={period} />
      </Sheet>
    </>
  )
}

function ExportAllSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { employees, entries, settings } = useStore()
  const f = useFmt()
  const period = usePeriod()
  const { from, to } = period.period
  const total = employees.reduce((n, e) => n + summarize(e, entries, settings, from, to).pay, 0)
  return (
    <Sheet open={open} onClose={onClose} title={f.t('export.allTitle')}>
      <div className="stack">
        <PeriodPicker state={period} />
        <p className="sheet-total"><span className="muted">{f.t('sum.total')}</span> <span className="num">{f.money(total)}</span></p>
        <ExportFormats emps={sortByName(employees, f.locale)} period={period.period} />
      </div>
    </Sheet>
  )
}

/**
 * Keeps a phone number to its digits and the few symbols a number needs.
 * Arabic-Indic digits (٠١٢…) and their Persian forms become plain 0-9, so a tel: link
 * works on every phone and the number stays readable.
 */
const cleanPhone = (s: string) => s
  .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) & 0xf))
  .replace(/[^0-9+() -]/g, '')

/** `step` is editing several people one after another: Save and Skip move on, Cancel (Stop) ends it. */
export type EditStep = { onNext: () => void; last: boolean }

export function EmployeeForm({ open, emp, title, step, onClose, onCreated, onDeleted }: {
  open: boolean
  emp?: Employee
  title?: string
  step?: EditStep
  onClose: () => void
  onCreated?: (id: string) => void
  onDeleted?: () => void
}) {
  const { t } = useFmt()
  return (
    <Sheet open={open} onClose={onClose} title={title ?? (emp ? t('emp.edit') : t('emp.add'))}>
      {/* keyed: editing several people one after another starts each form from that person */}
      <EmployeeFormBody key={emp?.id} emp={emp} step={step} onClose={onClose} onCreated={onCreated} onDeleted={onDeleted} />
    </Sheet>
  )
}

function EmployeeFormBody({ emp, step, onClose, onCreated, onDeleted }: { emp?: Employee; step?: EditStep; onClose: () => void; onCreated?: (id: string) => void; onDeleted?: () => void }) {
  const done = step ? step.onNext : onClose
  const { settings } = useStore()
  const f = useFmt()
  const { t } = f
  const [name, setName] = useState(emp?.name ?? '')
  const [phone, setPhone] = useState(emp?.phone ?? '')
  // the own amount for the pay type in use; the other type's own amount is kept as it is
  const byDay = settings.payBy === 'day'
  const fallback = defaultRate(settings)
  const ownNow = emp ? ownRate(emp, settings) : undefined
  const [rate, setRate] = useState(ownNow === undefined ? '' : numText(ownNow))
  const [error, setError] = useState('')
  const [rateError, setRateError] = useState('')
  const [askingDelete, setAskingDelete] = useState(false)

  const submit = () => {
    if (!name.trim()) return setError(t('emp.nameRequired'))
    const r = rate.trim() ? parseNum(rate) : undefined
    if (r !== undefined && !(r >= 0)) return setRateError(t('emp.rateInvalid'))
    const own = byDay ? { rate: emp?.rate, dayRate: r } : { rate: r, dayRate: emp?.dayRate }
    const id = saveEmployee({ id: emp?.id, name: name.trim(), phone: cleanPhone(phone).trim() || undefined, ...own })
    done()
    if (!emp) onCreated?.(id)
  }

  const remove = () => {
    if (emp) setAskingDelete(true)
  }
  const reallyDelete = () => {
    if (!emp) return
    const removed = deleteEmployee(emp.id)
    done()
    onDeleted?.()
    if (removed) showToast(t('toast.employeeDeleted', { name: emp.name }), () => restoreEmployee(removed))
  }

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); submit() }}>
      <Field label={t('emp.name')} error={error}>
        <input value={name} data-autofocus={emp ? undefined : ''} onChange={(e) => { setName(e.target.value); setError('') }} />
      </Field>
      <Field label={t('emp.phone')} hint={t('emp.optional')}>
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(cleanPhone(e.target.value))}
        />
      </Field>
      <Field
        label={t(byDay ? 'emp.dayRate' : 'emp.rate')}
        error={rateError}
        hint={fallback > 0 ? t(byDay ? 'emp.dayRateHint' : 'emp.rateHint', { rate: f.money(fallback) }) : t(byDay ? 'emp.dayRateHintUnset' : 'emp.rateHintUnset')}
      >
        <input type="text" inputMode="decimal" value={rate} placeholder={fallback > 0 ? numText(fallback) : undefined} aria-invalid={!!rateError} onChange={(e) => { setRate(e.target.value); setRateError('') }} onBlur={() => { if (parseNum(rate) >= 0) setRate(numText(parseNum(rate))) }} />
      </Field>
      <div className="actions">
        {/* editing several in a row: deleting has its own button in the select bar */}
        {emp && !step && <button type="button" className="btn btn-danger" onClick={remove}>{t('emp.delete')}</button>}
        <span className="spacer" />
        <button type="button" className="btn btn-ghost" onClick={onClose}>{step ? t('bulk.stop') : t('common.cancel')}</button>
        {step && !step.last && <button type="button" className="btn btn-secondary" onClick={step.onNext}>{t('bulk.skip')}</button>}
        <button type="submit" className="btn btn-primary">{step && !step.last ? t('bulk.saveNext') : t('common.save')}</button>
      </div>
      <ConfirmSheet
        open={askingDelete}
        title={t('emp.delete')}
        message={t('emp.deleteConfirm', { name: emp?.name ?? '' })}
        confirmLabel={t('emp.delete')}
        danger
        onConfirm={reallyDelete}
        onClose={() => setAskingDelete(false)}
      />
    </form>
  )
}
