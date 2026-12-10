import { useEffect, useState } from 'react'
import { ArrowLeftIcon, CheckIcon, ExportIcon, FileCsvIcon, FilePdfIcon, FileXlsIcon, PencilSimpleIcon, PlusIcon, ShareNetworkIcon } from '@phosphor-icons/react'
import { useFmt } from '../i18n'
import { rateOf, summarize } from '../pay'
import type { Period } from '../export'
import { deleteEmployee, getState, isoDate, markPaid, matchesSearch, parseNum, saveEmployee, sortByName, useStore, type Employee } from '../store'
import { ConfirmSheet, Empty, Field, PeriodPicker, SearchField, Sheet, useNow, usePeriod } from '../ui'
import { DaySheet } from './Day'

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
  const shown = sortByName(employees, f.locale).filter((e) => matchesSearch(e, q))

  // A new person lands somewhere in the alphabetical list, so keep the list in place and point
  // at the row instead. A search filter would hide it, so clear the search.
  const created = (id: string) => {
    setQ('')
    setNewId(id)
  }
  useEffect(() => {
    if (!newId) return
    document.getElementById(`emp-${newId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    const timer = setTimeout(() => setNewId(null), 2600)
    return () => clearTimeout(timer)
  }, [newId])

  return (
    <>
      <header className="top">
        <h1>{t('nav.employees')}</h1>
        <div className="top-actions">
          {employees.length > 0 && (
            <button className="btn btn-secondary btn-small" onClick={() => setExporting(true)}><FileXlsIcon size={18} />{t('emp.exportAll')}</button>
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
          {shown.length === 0 && <p className="muted pad">{t('emp.noMatch', { q })}</p>}
          {shown.length > 0 && <ul className="list">
            {shown.map((e) => {
              const r = summarize(e, entries, settings, from, to)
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

function EmployeeDetail({ emp, onBack }: { emp: Employee; onBack: () => void }) {
  const { entries, settings, paid } = useStore()
  useNow(60_000) // shifts on the clock keep counting
  const f = useFmt()
  const { t } = f
  const period = usePeriod()
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState<string | null>(null)
  const [ask, setAsk] = useState<{ date: string; on: boolean } | null>(null)
  const r = summarize(emp, entries, settings, period.period.from, period.period.to, Date.now(), paid)

  // both ways change what the books say, so both ask first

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
        <ul className="list days">
          {r.days.map((d) => (
            <li key={d.date} className="day-line">
              <button className="day-row" onClick={() => setDay(d.date)}>
                <span className="day-date">{f.day(d.date)}</span>
                <span className="day-times num muted">
                  {d.entries.map((e) => (e.hours != null ? f.hm(e.hours * 60) : `${e.start}-${e.end ?? '…'}`)).join('  ')}
                </span>
                <span className="day-figs num">
                  {d.minutes === 0 ? <span className="live">{t('entry.open')}</span> : <span>{f.hm(d.minutes)}</span>}
                  {d.overtime > 0 && <span className="ot">+{f.hm(d.overtime)}</span>}
                </span>
              </button>
              <button
                className={`day-paid${d.paid ? ' is-paid' : ''}`}
                aria-pressed={d.paid}
                aria-label={d.paid ? t('pay.markUnpaid') : t('pay.markPaid')}
                onClick={() => setAsk({ date: d.date, on: !d.paid })}
              >
                <CheckIcon size={20} weight={d.paid ? 'bold' : 'regular'} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <EmployeeForm open={editing} emp={emp} onClose={() => setEditing(false)} onDeleted={onBack} />
      <DaySheet date={day} empId={emp.id} onClose={() => setDay(null)} />
      <ConfirmSheet
        open={!!ask}
        title={ask?.on ? t('pay.markPaid') : t('pay.markUnpaid')}
        message={ask ? t(ask.on ? 'pay.confirm' : 'pay.confirmUnpaid', { date: f.day(ask.date) }) : ''}
        confirmLabel={ask?.on ? t('pay.markPaid') : t('pay.markUnpaid')}
        onConfirm={() => ask && markPaid(emp.id, ask.date, ask.on)}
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
    deleteEmployee(emp.id)
    onClose()
    onDeleted?.()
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
        onConfirm={reallyDelete}
        onClose={() => setAskingDelete(false)}
      />
    </form>
  )
}
