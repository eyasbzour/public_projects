import type { ReactNode } from 'react'
import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function Segmented<V extends string>({ value, options, onChange, label }: { value: V; options: [V, string][]; onChange: (v: V) => void; label?: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  )
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {hint && <p className="empty-hint">{hint}</p>}
      {action}
    </div>
  )
}

/** Search box with its icon and one clear button (the browser's own clear button is hidden in CSS). */
export function SearchField({ value, onChange, placeholder, autoFocus }: {
  value: string
  onChange: (q: string) => void
  placeholder: string
  autoFocus?: boolean
}) {
  const { t } = useFmt()
  return (
    <div className="search">
      <MagnifyingGlassIcon size={18} aria-hidden />
      <input
        type="search"
        enterKeyHint="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        data-autofocus={autoFocus ? '' : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="search-clear" aria-label={t('common.clear')} onClick={() => onChange('')}>
          <XIcon size={16} weight="bold" />
        </button>
      )}
    </div>
  )
}

/**
 * A row's tick box for picking several. It is there before picking starts, hidden, with its place
 * kept, so starting and stopping never resizes the row. The label covers the row: all of it ticks.
 */
export function PickBox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="pick-box">
      <input type="checkbox" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/** Select, or Cancel while picking: both words share one button as wide as the longer, so it stays put. */
export function SelectToggle({ picking, onClick }: { picking: boolean; onClick: () => void }) {
  const { t } = useFmt()
  return (
    <button className="btn btn-secondary btn-small btn-swap" onClick={onClick}>
      <span className={picking ? 'is-off' : undefined}>{t('today.select')}</span>
      <span className={picking ? undefined : 'is-off'}>{t('common.cancel')}</span>
    </button>
  )
}
