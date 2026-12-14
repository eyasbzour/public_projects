import { useState } from 'react'
import { useFmt } from '../lib/i18n'
import { useBack } from './hooks'

/** Ticking several people in a list to act on them together. Android back stops it. */
export function usePicking() {
  const [ids, setIds] = useState<Set<string> | null>(null) // null while not picking
  const stop = () => setIds(null)
  useBack(ids != null, stop)
  return {
    on: ids != null,
    count: ids?.size ?? 0,
    has: (id: string) => ids?.has(id) ?? false,
    tick: (which: string[], on: boolean) => setIds((was) => {
      const next = new Set(was)
      for (const id of which) if (on) next.add(id); else next.delete(id)
      return next
    }),
    toggle: () => setIds(ids ? null : new Set()),
    stop,
    /** goes on the list and its header, which make room for the boxes from it */
    cls: ids ? ' is-picking' : '',
  }
}
export type Picking = ReturnType<typeof usePicking>

/**
 * A row's tick box. It is there before picking starts, hidden, with its place kept, so starting and
 * stopping never resizes the row. The label covers the row: all of it ticks.
 */
export function PickBox({ picking, id, label }: { picking: Picking; id: string; label: string }) {
  return (
    <label className="pick-box">
      <input type="checkbox" aria-label={label} checked={picking.has(id)} onChange={(e) => picking.tick([id], e.target.checked)} />
    </label>
  )
}

/** Ticks everyone in `ids`, or clears them once all are ticked. With one person there is nothing to save. */
export function PickAll({ picking, ids, className = '' }: { picking: Picking; ids: string[]; className?: string }) {
  const { t } = useFmt()
  if (ids.length < 2) return null
  return (
    <label className={`pick-all${className}`}>
      <input type="checkbox" checked={ids.every(picking.has)} onChange={(e) => picking.tick(ids, e.target.checked)} />
      {t('pick.all')}
    </label>
  )
}

/** Select, or Cancel while picking: both words share one button as wide as the longer, so it stays put. */
export function SelectToggle({ picking, onClick = picking.toggle }: { picking: Picking; onClick?: () => void }) {
  const { t } = useFmt()
  return (
    <button className="btn btn-secondary btn-small btn-swap" onClick={onClick}>
      <span className={picking.on ? 'is-off' : undefined}>{t('today.select')}</span>
      <span className={picking.on ? undefined : 'is-off'}>{t('common.cancel')}</span>
    </button>
  )
}
