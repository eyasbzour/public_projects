import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, CheckCircleIcon, CircleDashedIcon, CircleIcon, ExportIcon, FileCsvIcon, FilePdfIcon, FileXlsIcon, PencilSimpleIcon, PlusIcon, ShareNetworkIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { defaultRate, isOpen, ownRate, perKey, rateOf, summarize, teamTotal, type DayRow } from '../lib/pay'
import type { Period } from '../lib/export'
import { deleteEmployees, getState, saveSettings, markPaid, numText, parseNum, saveEmployee, useStore } from '../lib/store'
import { type EmpSort, type Employee } from '../lib/types'
import { matchesSearch, sortByName } from '../lib/names'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { Empty, Field, SearchField } from '../components/ui'
import { PickAll, PickBox, SelectToggle, usePicking } from '../components/picking'
import { PaySheet } from '../components/PaySheet'
import { PeriodPicker, periodWords, usePeriod } from '../components/pickers/PeriodPicker'
import { useDesk, useNow } from '../components/hooks'
import { PencilRing } from '../components/Guide'
import { guidePerson, useGuide } from '../lib/guide'
import { Picker } from '../components/pickers/Picker'
import { AddEntrySheet, DaySheet } from './Day'
import { showToast } from '../components/toast'

export function Employees({ openId, setOpenId }: { openId: string | null; setOpenId: (id: string | null) => void }) {
  const { employees } = useStore()
  const { locale } = useFmt()
  const desk = useDesk()
  const open = employees.find((e) => e.id === openId)
  if (desk && employees.length > 0) {
    const beside = open ?? sortByName(employees, locale)[0]
    return (
      <div className="panes panes-people">
        <div className="screen"><EmployeeList onOpen={setOpenId} openId={beside.id} /></div>
        <div className="screen" key={beside.id}><EmployeeDetail emp={beside} /></div>
      </div>
    )
  }
  return open ? <EmployeeDetail emp={open} onBack={() => setOpenId(null)} /> : <EmployeeList onOpen={setOpenId} />
}

/** `openId` is the person open beside the list, on a wide window. */
function EmployeeList({ onOpen, openId }: { onOpen: (id: string) => void; openId?: string }) {
  const { employees, entries, settings } = useStore()
  useNow(60_000) // shifts on the clock keep counting
  const f = useFmt()
  const { t } = f
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [exporting, setExporting] = useState(false)
  const guide = useGuide()
  const guided = guide === 'see' ? guidePerson(sortByName(employees, f.locale), entries) : undefined
  const [newId, setNewId] = useState<string | null>(null)
  const picking = usePicking() // to pay, unpay, edit or delete several at once
  const [ask, setAsk] = useState<'pay' | 'unpay' | 'delete' | null>(null)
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
    const at = `${e.date} ${isOpen(e) ? '~' : e.start ?? ''}`
    if (at > (last.get(e.empId) ?? '')) last.set(e.empId, at)
  }
  const sort = settings.empSort
  const byName = sortByName(employees, f.locale) // ties keep name order: sort() is stable
  const ordered = sort === 'pay' ? byName.sort((a, b) => sums.get(b.id)!.pay - sums.get(a.id)!.pay)
    : sort === 'recent' ? byName.sort((a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? ''))
    : byName
  const shown = ordered.filter((e) => matchesSearch(e, q))

  const chosen = employees.filter((e) => picking.has(e.id))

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
            <div className={`list-head${picking.cls}`}>
              <div className="list-head-swap">
                <div className="when-picking">
                  <PickAll picking={picking} ids={shown.map((e) => e.id)} />
                  <span>{t('bulk.picked', { n: picking.count })}</span>
                </div>
                {employees.length >= 3 && (
                  <div className="when-not">
                    <span>{shown.length === 1 ? t('emp.count1') : t('emp.count', { n: shown.length })}</span>
                    <span className="spacer" />
                    <Picker className="picker-sort" value={sort} onChange={(v) => saveSettings({ empSort: v as EmpSort })} title={t('emp.sort')}
                      options={[{ value: 'name', label: t('emp.sortName') }, { value: 'pay', label: t('emp.sortPay') }, { value: 'recent', label: t('emp.sortRecent') }]} />
                  </div>
                )}
              </div>
              <SelectToggle picking={picking} />
            </div>
          )}
          {/* most pay in which period: chosen right here, where the order depends on it */}
          {sort === 'pay' && employees.length >= 3 && shown.length > 0 && <PeriodPicker state={period} />}
          {shown.length === 0 && <p className="muted pad">{t('emp.noMatch', { q })}</p>}
          {shown.length > 0 && <ul className={`list${picking.cls}`}>
            {shown.map((e, i) => {
              const r = sums.get(e.id)!
              return (
                <li key={e.id} id={`emp-${e.id}`} className={e.id === newId ? 'is-new' : undefined}>
                  <PickBox picking={picking} id={e.id} label={`${e.name}, ${f.money(r.pay)}, ${f.hm(r.minutes)} ${when}`} />
                  <button className="emp-row" aria-current={e.id === openId || undefined} inert={picking.on} onClick={() => onOpen(e.id)}>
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

      <div className={`pick-bar${picking.on ? ' is-on' : ''}`}>
        {picking.on && (picking.count === 0 ? <span className="muted">{t('bulk.hint')}</span> : (
            <>
              <button className="btn btn-primary" onClick={() => setAsk('pay')}>{t('bulk.pay')}</button>
              <button className="btn btn-secondary" onClick={() => setAsk('unpay')}>{t('bulk.unpay')}</button>
              <button className="btn btn-secondary" onClick={() => { const ids = chosen.map((e) => e.id); setEditTotal(ids.length); setEditQueue(ids); picking.stop() }}>{t('common.edit')}</button>
              <button className="btn btn-danger" onClick={() => setAsk('delete')}>{t('common.delete')}</button>
            </>
          ))}
      </div>
      <ConfirmSheet
        open={ask === 'delete'}
        title={t('emp.delete')}
        message={t('bulk.deleteQ', { people: f.people(chosen.length) })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => {
          showToast(t('bulk.deleted', { n: chosen.length }), deleteEmployees(chosen.map((e) => e.id)))
          picking.stop()
        }}
        onClose={() => setAsk(null)}
      />
      <PaySheet kind={ask === 'delete' ? null : ask} people={chosen} onClose={() => setAsk(null)} onDone={picking.stop} />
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

/** Without `onBack` it is beside the list, which is the way to anyone else. */
function EmployeeDetail({ emp, onBack }: { emp: Employee; onBack?: () => void }) {
  const { entries, settings, paid } = useStore()
  useNow(60_000) // shifts on the clock keep counting
  const f = useFmt()
  const { t } = f
  const period = usePeriod()
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // marking and un-marking both change what the books say, so both ask first
  const [ask, setAsk] = useState<PayQuestion | null>(null)
  const r = summarize(emp, entries, settings, period.period.from, period.period.to, paid)
  const question = (d: DayRow) =>
    setAsk(d.changed ? { kind: 'again', date: d.date, now: d.pay, was: d.paidAmount } : { kind: d.paid ? 'unpay' : 'pay', date: d.date, now: d.pay, was: d.paidAmount })

  return (
    <>
      <header className="top">
        {onBack && <button className="icon-btn" aria-label={t('common.back')} onClick={onBack}><ArrowLeftIcon size={20} className="flip" /></button>}
        <div className="top-title">
          <h1 dir="auto">{emp.name}</h1>
          <p className="muted num">
            {f.rates(r.by)}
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
          {r.days.map((d) => {
            const growing = d.settle === 'growing'
            return (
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
                      {t(d.owed > 0 ? 'pay.owedMore' : 'pay.overpaid', { amount: f.money(Math.abs(d.owed)) })}
                    </span>
                  )}
                </span>
              </button>
              <button
                className={`day-paid${d.paid ? ' is-paid' : ''}${d.changed ? ' is-changed' : ''}`}
                aria-pressed={d.paid}
                aria-label={growing ? t('pay.openShift') : d.changed ? t('pay.markAgain') : d.paid ? t('pay.markUnpaid') : t('pay.markPaid')}
                title={growing ? t('pay.openShift') : undefined}
                disabled={growing}
                onClick={() => question(d)}
              >
                {/* a round checkbox: empty is owed, filled is paid; a warning when the pay moved after paying */}
                {d.changed ? <WarningCircleIcon size={24} weight="fill" />
                  : d.paid ? <CheckCircleIcon size={24} weight="fill" />
                  : d.open ? <CircleDashedIcon size={24} />
                  : <CircleIcon size={24} />}
              </button>
            </li>
            )
          })}
        </ul>
        </>
      )}

      <EmployeeForm open={editing} emp={emp} onClose={() => setEditing(false)} onDeleted={onBack} />
      <DaySheet date={day} empId={emp.id} onClose={() => setDay(null)} />
      <AddEntrySheet empId={emp.id} open={adding} onClose={() => setAdding(false)} />
      <ConfirmSheet
        open={!!ask}
        title={ask?.kind === 'unpay' ? t('pay.markUnpaid') : t('pay.markPaid')}
        message={!ask ? '' : t(ask.kind === 'pay' ? 'pay.confirm' : ask.kind === 'unpay' ? 'pay.confirmUnpaid' : 'pay.confirmAgain', {
          date: f.day(ask.date), now: f.money(ask.now), was: f.money(ask.was),
        })}
        confirmLabel={ask?.kind === 'unpay' ? t('pay.markUnpaid') : t('pay.markPaid')}
        onConfirm={() => ask && markPaid([{ empId: emp.id, date: ask.date, amount: ask.kind === 'unpay' ? null : ask.now }])}
        onClose={() => setAsk(null)}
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
  const total = teamTotal(employees.map((e) => summarize(e, entries, settings, from, to))).pay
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
    const undo = deleteEmployees([emp.id])
    done()
    onDeleted?.()
    showToast(t('toast.employeeDeleted', { name: emp.name }), undo)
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
        hint={`${fallback > 0 ? t(byDay ? 'emp.dayRateHint' : 'emp.rateHint', { rate: f.money(fallback) }) : t(byDay ? 'emp.dayRateHintUnset' : 'emp.rateHintUnset')}${emp ? ` ${t('emp.rateFrom')}` : ''}`}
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
