import * as XLSX from 'xlsx'
import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { shareFile } from './files'
import { formatters, type Fmt } from './i18n'
import { perKey, summarize, type DayRow } from './pay'
import { drawPages, pagesToPdf, type Section } from './pdf'
import type { Employee, State } from './types'

export type Period = { from: string; to: string }

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const sheetName = (name: string, used: Set<string>) => {
  const base = name.replace(/[[\]:*?/\\]/g, '').slice(0, 28) || 'Sheet'
  let n = base
  for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base} ${i}`
  used.add(n.toLowerCase())
  return n
}

const fileSafe = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, '_')
const fileName = (emps: Employee[], p: Period, ext: string) =>
  `daftar_${emps.length === 1 ? fileSafe(emps[0].name) : 'all'}_${p.from}_${p.to}.${ext}`

/** A day's shifts as text: 08:00-12:00, 13:00 (On shift), or plain hours. */
const timesOf = (d: DayRow, f: Fmt) =>
  d.entries.map((x) => (x.hours != null || x.end ? f.entry(x) : `${f.time(x.start!)} (${f.t('entry.open')})`)).join(f.listSep)

/** A day's paid state in words: paid, not paid, or paid at an amount its pay has since moved from. */
function paidLabel(d: DayRow, f: Fmt) {
  if (d.changed) return f.t(d.pay > d.paidAmount ? 'pay.changedOwed' : 'pay.changedOver', { was: f.money(d.paidAmount), amount: f.money(Math.abs(d.pay - d.paidAmount)) })
  return d.paid ? f.t('sum.paid') : f.t('pay.unpaid')
}

/** One row per employee per day: the plain table any spreadsheet app reads. UTF-8 with a BOM so Excel shows Arabic. */
export async function exportCsv(emps: Employee[], state: State, p: Period) {
  const f = formatters(state.settings)
  const { t } = f
  const s = state.settings
  const h = f.decimalHours
  const quote = (v: string | number) => {
    const str = String(v)
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
  }
  const rows: (string | number)[][] = [[t('x.employee'), t('x.date'), t('x.times'), t('sum.hours'), t('sum.regular'), t('sum.overtime'), t(s.payBy === 'day' ? 'sum.dayRate' : 'sum.rate'), `${t('sum.pay')} (${s.currency})`, t('sum.paid')]]
  for (const e of emps) {
    const r = summarize(e, state.entries, s, p.from, p.to, state.paid)
    for (const d of r.days) rows.push([e.name, d.date, timesOf(d, f), h(d.minutes), h(d.regular), h(d.overtime), r.rate, d.pay, paidLabel(d, f)])
  }
  const csv = '\uFEFF' + rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n'
  const bytes = new TextEncoder().encode(csv)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  await shareFile(fileName(emps, p, 'csv'), btoa(bin), 'text/csv')
}

/** Printable report: a summary table, then each employee's days. */
export async function exportPdf(emps: Employee[], state: State, p: Period) {
  const f = formatters(state.settings)
  const { t } = f
  const s = state.settings
  const sums = emps.map((e) => ({ e, r: summarize(e, state.entries, s, p.from, p.to, state.paid) }))
  const sections: Section[] = []
  if (emps.length > 1) {
    sections.push({
      title: t('x.summary'),
      table: {
        columns: [
          { label: t('x.employee'), width: 0.26, align: 'start' },
          { label: t('sum.days'), width: 0.08, align: 'end' },
          { label: t('sum.hours'), width: 0.13, align: 'end' },
          { label: t('sum.overtime'), width: 0.13, align: 'end' },
          { label: t('sum.pay'), width: 0.13, align: 'end' },
          { label: t('sum.paid'), width: 0.13, align: 'end' },
          { label: t('sum.remaining'), width: 0.14, align: 'end' },
        ],
        rows: sums.map(({ e, r }) => [e.name, String(r.days.length), f.hm(r.minutes), f.hm(r.overtime), f.money(r.pay), f.money(r.paid), f.money(r.remaining)]),
        totals: [[
          t('sum.total'), '',
          f.hm(sums.reduce((n, x) => n + x.r.minutes, 0)),
          f.hm(sums.reduce((n, x) => n + x.r.overtime, 0)),
          f.money(sums.reduce((n, x) => n + x.r.pay, 0)),
          f.money(sums.reduce((n, x) => n + x.r.paid, 0)),
          f.money(sums.reduce((n, x) => n + x.r.remaining, 0)),
        ]],
      },
    })
  }
  for (const { e, r } of sums) {
    if (!r.days.length && emps.length > 1) continue // nobody needs an empty table per person
    sections.push({
      title: e.name,
      subtitle: `${t(perKey(s), { rate: f.money(r.rate) })}${e.phone ? `   ${e.phone}` : ''}`,
      table: {
        columns: [
          { label: t('x.date'), width: 0.18, align: 'start' },
          { label: t('x.times'), width: 0.27, align: 'start' },
          { label: t('sum.hours'), width: 0.14, align: 'end' },
          { label: t('sum.overtime'), width: 0.12, align: 'end' },
          { label: t('sum.paid'), width: 0.13, align: 'start' },
          { label: t('sum.pay'), width: 0.16, align: 'end' },
        ],
        rows: r.days.map((d) => [f.day(d.date), timesOf(d, f), f.hm(d.minutes), d.overtime ? f.hm(d.overtime) : '', paidLabel(d, f), f.money(d.pay)]),
        totals: [
          [t('sum.total'), '', f.hm(r.minutes), f.hm(r.overtime), '', f.money(r.pay)],
          [t('sum.paid'), '', '', '', '', f.money(r.paid)],
          [t('sum.remaining'), '', '', '', '', f.money(r.remaining)],
        ],
      },
    })
  }
  const pages = drawPages(s.bizName || t('app.name'), `${f.date(p.from)} - ${f.date(p.to)}${s.bizPhone ? ` · ${s.bizPhone}` : ''}`, sections, s.lang === 'ar')
  await shareFile(fileName(emps, p, 'pdf'), pagesToPdf(pages), 'application/pdf')
}

export async function exportExcel(emps: Employee[], state: State, p: Period) {
  const f = formatters(state.settings)
  const { t } = f
  const s = state.settings
  const h = f.decimalHours
  const wb = XLSX.utils.book_new()
  const used = new Set<string>()
  const periodRow = [t('x.period'), `${f.date(p.from)} - ${f.date(p.to)}`]
  const bizHead: (string | number)[][] = []
  if (s.bizName) bizHead.push([s.bizName])
  if (s.bizPhone) bizHead.push([s.bizPhone])
  if (bizHead.length) bizHead.push([])

  const sums = emps.map((e) => ({ e, r: summarize(e, state.entries, s, p.from, p.to, state.paid) }))

  const summary = [
    ...bizHead,
    periodRow,
    [],
    [t('x.employee'), t('sum.days'), t('sum.hours'), t('sum.regular'), t('sum.overtime'), ...(s.payBy === 'day' ? [t('sum.dayRate'), t('sum.extraRate')] : [t('sum.rate'), t('sum.otRate')]), `${t('sum.pay')} (${s.currency})`, `${t('sum.paid')} (${s.currency})`, `${t('sum.remaining')} (${s.currency})`],
    ...sums.map(({ e, r }) => [e.name, r.days.length, h(r.minutes), h(r.regular), h(r.overtime), r.rate, r.extra, r.pay, r.paid, r.remaining]),
    [t('sum.total'), '', h(sums.reduce((n, x) => n + x.r.minutes, 0)), h(sums.reduce((n, x) => n + x.r.regular, 0)), h(sums.reduce((n, x) => n + x.r.overtime, 0)), '', '', Math.round(sums.reduce((n, x) => n + x.r.pay, 0) * 100) / 100, Math.round(sums.reduce((n, x) => n + x.r.paid, 0) * 100) / 100, Math.round(sums.reduce((n, x) => n + x.r.remaining, 0) * 100) / 100],
  ]
  const ws = XLSX.utils.aoa_to_sheet(summary)
  ws['!cols'] = [{ wch: 24 }, { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 16 }]
  XLSX.utils.book_append_sheet(wb, ws, sheetName(t('x.summary'), used))

  for (const { e, r } of sums) {
    const rows = [
      ...bizHead,
      [e.name, ...(e.phone ? [e.phone] : [])],
      periodRow,
      [],
      [t('x.date'), t('x.times'), t('sum.hours'), t('sum.regular'), t('sum.overtime'), `${t('sum.pay')} (${s.currency})`, t('sum.paid')],
      ...r.days.map((d) => [
        d.date,
        timesOf(d, f),
        h(d.minutes), h(d.regular), h(d.overtime), d.pay, paidLabel(d, f),
      ]),
      [t('sum.total'), '', h(r.minutes), h(r.regular), h(r.overtime), r.pay],
      [`${t('sum.paid')} (${s.currency})`, '', '', '', '', r.paid],
      [`${t('sum.remaining')} (${s.currency})`, '', '', '', '', r.remaining],
    ]
    const sh = XLSX.utils.aoa_to_sheet(rows)
    sh['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 12 }, { wch: 10 }]
    XLSX.utils.book_append_sheet(wb, sh, sheetName(e.name, used))
  }

  if (s.lang === 'ar') wb.Workbook = { Views: [{ RTL: true }] }
  await shareFile(fileName(emps, p, 'xlsx'), XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }), XLSX_MIME)
}

export async function shareText(emps: Employee[], state: State, p: Period) {
  const f = formatters(state.settings)
  const { t } = f
  const head = [state.settings.bizName, state.settings.bizPhone].filter(Boolean).join(' · ') || t('app.name')
  const lines = [`${head}: ${f.date(p.from)} - ${f.date(p.to)}`, '']
  let total = 0, paid = 0, remaining = 0
  for (const e of emps) {
    const r = summarize(e, state.entries, state.settings, p.from, p.to, state.paid)
    total += r.pay
    paid += r.paid
    remaining += r.remaining
    lines.push(`${e.name}`)
    lines.push(`  ${t('sum.hours')}: ${f.hm(r.minutes)}  ${t('sum.overtime')}: ${f.hm(r.overtime)}`)
    if (emps.length === 1) {
      for (const d of r.days) {
        const mark = ` (${paidLabel(d, f)})`
        lines.push(`  ${f.day(d.date)}: ${timesOf(d, f)} = ${f.hm(d.minutes)}${mark}`)
      }
    }
    lines.push(`  ${t('sum.pay')}: ${f.money(r.pay)}`)
    lines.push(`  ${t('sum.paid')}: ${f.money(r.paid)}  ${t('sum.remaining')}: ${f.money(r.remaining)}`, '')
  }
  if (emps.length > 1) {
    lines.push(`${t('sum.total')}: ${f.money(total)}`)
    lines.push(`${t('sum.paid')}: ${f.money(paid)}  ${t('sum.remaining')}: ${f.money(remaining)}`)
  }
  const text = lines.join('\n').trim()

  if (Capacitor.isNativePlatform()) await Share.share({ text })
  else if (navigator.share) await navigator.share({ text })
  else await navigator.clipboard.writeText(text)
}
