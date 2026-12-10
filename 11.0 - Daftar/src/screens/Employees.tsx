import { Fragment, useEffect, useState } from 'react'
import { ArrowLeftIcon, CheckCircleIcon, CircleDashedIcon, CircleIcon, ExportIcon, FileCsvIcon, FilePdfIcon, FileXlsIcon, PencilSimpleIcon, PlusIcon, ShareNetworkIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { useFmt } from '../i18n'
import { rateOf, summarize, type DayRow } from '../pay'
import type { Period } from '../export'
import { deleteEmployee, getState, saveSettings, type EmpSort, restoreEmployee, isoDate, markPaid, matchesSearch, parseNum, saveEmployee, sortByName, useStore, type Employee } from '../store'
import { ConfirmSheet, Empty, Field, PeriodPicker, SearchField, Sheet, useNow, usePeriod } from '../ui'
import { Picker } from '../Picker'
import { DaySheet } from './Day'
import { showToast } from '../toast'

export function Employees({ openId, setOpenId }: { openId: string | null; setOpenId: (id: string | null) => void }) {
  const { employees } = useStore()
  const open = employees.find((e) => e.id === openId)
  return open ? <EmployeeDetail emp={open} onBack={() => setOpenId(null)} /> : <EmployeeList onOpen={setOpenId} />
}

function EmployeeList({ onOpen }: { onOpen: (id: string) => void }) {
  const { employees, entries, settings } = useStore()
  useNow(60_000) // shifts on the clock keep counting
  const f = useFmt()
  const { t } = f
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [newId, setNewId] = useState<string | null>(null)

  const now = new Date()
  const from = isoDate(new Date(now.getFullYear(), now.getMonth(), 1))
  const to = isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0))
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
          <button className="icon-btn icon-btn-accent" aria-label={t('emp.add')} onClick={() => setAdding(true)}><PlusIcon size={20} weight="bold" /></button>
        </div>
      </header>

      {employees.length === 0 ? (
        <Empty
          title={t('emp.none')}
          hint={t('emp.noneHint')}
          action={<button className="btn btn-primary" onClick={() => setAdding(true)}><PlusIcon size={18} />{t('emp.add')}</button>}
        />
      ) : (
        <>
          <div className="sticky-search"><SearchField value={q} onChange={setQ} placeholder={t('emp.search')} /></div>
          {/* with a few people, a quiet line over the list: how many, and a sort that stays as chosen */}
          {employees.length >= 3 && shown.length > 0 && (
            <div className="list-head">
              <span>{shown.length === 1 ? t('emp.count1') : t('emp.count', { n: shown.length })}</span>
              <Picker className="picker-sort" value={sort} onChange={(v) => saveSettings({ empSort: v as EmpSort })} title={t('emp.sort')}
                options={[{ value: 'name', label: t('emp.sortName') }, { value: 'pay', label: t('emp.sortPay') }, { value: 'recent', label: t('emp.sortRecent') }]} />
            </div>
          )}
          {shown.length === 0 && <p className="muted pad">{t('emp.noMatch', { q })}</p>}
          {shown.length > 0 && <ul className="list">
            {shown.map((e) => {
              const r = sums.get(e.id)!
              return (
                <li key={e.id} id={`emp-${e.id}`} className={e.id === newId ? 'is-new' : undefined}>
                  <button className="emp-row" onClick={() => onOpen(e.id)}>
                    <span className="emp-main">
                      <span className="emp-name" dir="auto">{e.name}</span>
                      <span className="emp-sub">
                        {t('emp.perHour', { rate: f.money(rateOf(e, settings)) })}
                        {e.rate != null && <span className="tag">{t('emp.ownRate')}</span>}
                      </span>
                    </span>
                    <span className="emp-figs num">
                      <span>{f.money(r.pay)}</span>
                      <span className="muted">{f.hm(r.minutes)} {t('emp.thisMonth')}</span>
                    </span>
                  </button>
                  {e.id === newId && (
                    <svg className="row-trace" aria-hidden="true">
                      <rect width="100%" height="100%" rx="8" pathLength={100} />
                    </svg>
                  )}
                </li>
              )
            })}
          </ul>}
        </>
      )}

      <EmployeeForm open={adding} onClose={() => setAdding(false)} onCreated={created} />
      <ExportAllSheet open={exporting} onClose={() => setExporting(false)} />
    </>
  )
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
            {t('emp.perHour', { rate: f.money(r.rate) })}
            {emp.rate != null && <span className="tag">{t('emp.ownRate')}</span>}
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

      <ExportButton emps={[emp]} period={period.period} />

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
      const x = await import('../export')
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

export function EmployeeForm({ open, emp, onClose, onCreated, onDeleted }: {
  open: boolean
  emp?: Employee
  onClose: () => void
  onCreated?: (id: string) => void
  onDeleted?: () => void
}) {
  const { t } = useFmt()
  return (
    <Sheet open={open} onClose={onClose} title={emp ? t('emp.edit') : t('emp.add')}>
      <EmployeeFormBody emp={emp} onClose={onClose} onCreated={onCreated} onDeleted={onDeleted} />
    </Sheet>
  )
}

function EmployeeFormBody({ emp, onClose, onCreated, onDeleted }: { emp?: Employee; onClose: () => void; onCreated?: (id: string) => void; onDeleted?: () => void }) {
  const { settings } = useStore()
  const f = useFmt()
  const { t } = f
  const [name, setName] = useState(emp?.name ?? '')
  const [phone, setPhone] = useState(emp?.phone ?? '')
  const [rate, setRate] = useState(emp?.rate?.toString() ?? '')
  const [error, setError] = useState('')
  const [rateError, setRateError] = useState('')
  const [askingDelete, setAskingDelete] = useState(false)

  const submit = () => {
    if (!name.trim()) return setError(t('emp.nameRequired'))
    const r = rate.trim() ? parseNum(rate) : undefined
    if (r !== undefined && !(r >= 0)) return setRateError(t('emp.rateInvalid'))
    const id = saveEmployee({ id: emp?.id, name: name.trim(), phone: cleanPhone(phone).trim() || undefined, rate: r })
    onClose()
    if (!emp) onCreated?.(id)
  }

  const remove = () => {
    if (emp) setAskingDelete(true)
  }
  const reallyDelete = () => {
    if (!emp) return
    const removed = deleteEmployee(emp.id)
    onClose()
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
      <Field label={t('emp.rate')} error={rateError} hint={settings.rate > 0 ? t('emp.rateHint', { rate: f.money(settings.rate) }) : t('emp.rateHintUnset')}>
        <input type="text" inputMode="decimal" value={rate} placeholder={settings.rate > 0 ? String(settings.rate) : undefined} aria-invalid={!!rateError} onChange={(e) => { setRate(e.target.value); setRateError('') }} />
      </Field>
      <div className="actions">
        {emp && <button type="button" className="btn btn-danger" onClick={remove}>{t('emp.delete')}</button>}
        <span className="spacer" />
        <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn-primary">{t('common.save')}</button>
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
