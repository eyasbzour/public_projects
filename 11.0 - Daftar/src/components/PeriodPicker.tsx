import { useSyncExternalStore } from 'react'
import { useFmt } from '../lib/i18n'
import { isoDate } from '../lib/dates'
import { useStore } from '../lib/store'
import type { Period } from '../lib/export'
import { DateField } from './pickers/DateField'
import { Field, Segmented } from './ui'
export type Preset = 'today' | 'week' | 'month' | 'lastMonth' | 'custom'
const PRESETS: Preset[] = ['today', 'week', 'month', 'lastMonth', 'custom']

function presetRange(p: Exclude<Preset, 'custom'>, weekStart: number): Period {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth()
  if (p === 'today') return { from: isoDate(now), to: isoDate(now) }
  if (p === 'month') return { from: isoDate(new Date(y, m, 1)), to: isoDate(new Date(y, m + 1, 0)) }
  if (p === 'lastMonth') return { from: isoDate(new Date(y, m - 1, 1)), to: isoDate(new Date(y, m, 0)) }
  const back = (now.getDay() - weekStart + 7) % 7
  const start = new Date(y, m, now.getDate() - back)
  return { from: isoDate(start), to: isoDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)) }
}

/*
 * The period Employees shows: the list's figures, a person's page, Export all and bulk Pay all
 * read this one choice, kept on this phone (not in backups) so it stays as last picked.
 */
const PERIOD_KEY = 'daftar.period'
type PeriodChoice = { preset: Preset; custom: Period | null }
let periodChoice: PeriodChoice = (() => {
  try {
    const c = JSON.parse(localStorage.getItem(PERIOD_KEY) ?? 'null')
    if (PRESETS.includes(c?.preset)) return { preset: c.preset, custom: typeof c.custom?.from === 'string' && typeof c.custom?.to === 'string' ? c.custom : null }
  } catch { /* unreadable: start from the default */ }
  return { preset: 'month', custom: null }
})()
const periodListeners = new Set<() => void>()
function choosePeriod(c: PeriodChoice) {
  periodChoice = c
  localStorage.setItem(PERIOD_KEY, JSON.stringify(c))
  periodListeners.forEach((fn) => fn())
}
const watchPeriod = (fn: () => void) => { periodListeners.add(fn); return () => { periodListeners.delete(fn) } }

export function usePeriod() {
  const { weekStart } = useStore().settings
  const { preset, custom } = useSyncExternalStore(watchPeriod, () => periodChoice)
  const period = preset === 'custom' && custom ? custom : presetRange(preset === 'custom' ? 'month' : preset, weekStart)
  return {
    period,
    preset,
    /** Custom starts from the dates on show, to be adjusted from there */
    setPreset: (p: Preset) => choosePeriod({ preset: p, custom: p === 'custom' && preset !== 'custom' ? period : custom }),
    setCustom: (c: Period) => choosePeriod({ preset: 'custom', custom: c }),
  }
}

/** The period in words, after a figure: "today", "this week", or its dates when custom. */
export function periodWords(state: ReturnType<typeof usePeriod>, f: ReturnType<typeof useFmt>) {
  return state.preset === 'custom' ? f.span(state.period.from, state.period.to) : f.t(`when.${state.preset}`)
}

export function PeriodPicker({ state }: { state: ReturnType<typeof usePeriod> }) {
  const f = useFmt()
  const { t } = f
  const { preset, setPreset, period, setCustom } = state
  return (
    <div className="period">
      <Segmented
        label={t('x.period')}
        value={preset}
        onChange={setPreset}
        options={PRESETS.map((p) => [p, t(`period.${p}`)])}
      />
      {preset === 'custom' ? (
        // the date picked always stands: one past the other end brings that end along to the same day
        <div className="row-2">
          <Field label={t('period.from')}>
            <DateField
              value={period.from} title={t('period.from')}
              onChange={(from) => setCustom({ from, to: from > period.to ? from : period.to })}
              note={(d) => (d > period.to ? { text: t('period.movesTo') } : undefined)}
            />
          </Field>
          <Field label={t('period.to')}>
            <DateField
              value={period.to} title={t('period.to')}
              onChange={(to) => setCustom({ from: to < period.from ? to : period.from, to })}
              note={(d) => (d < period.from ? { text: t('period.movesFrom') } : undefined)}
            />
          </Field>
        </div>
      ) : (
        // "Week" is short for this week: the dates say which
        <p className="period-dates muted num">{f.span(period.from, period.to)}</p>
      )}
    </div>
  )
}
