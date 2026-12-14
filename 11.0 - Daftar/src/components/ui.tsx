import { useState, type ReactNode } from 'react'
import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import { numText, parseNum } from '../lib/store'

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
 * Keeps the typed text locally and stores the number only once it parses. `off` is for a number
 * that 0 turns off: an empty field means 0 too, and shows this word.
 */
export function NumberInput({ value, onCommit, min = 0, max = Infinity, suffix, off }: { value: number; onCommit: (n: number) => void; min?: number; max?: number; suffix?: string; off?: string }) {
  const show = (v: number) => (off && !v ? '' : numText(v))
  const read = (s: string) => (off && !s.trim() ? 0 : parseNum(s))
  const [text, setText] = useState(show(value))
  const n = read(text)
  const valid = n >= min && n <= max
  return (
    <span className="input-suffix">
      <input
        type="text"
        inputMode="decimal"
        value={text}
        placeholder={off}
        aria-invalid={!valid}
        onChange={(e) => {
          setText(e.target.value)
          const v = read(e.target.value)
          if (v >= min && v <= max) onCommit(v)
        }}
        onBlur={() => setText(show(value))}
      />
      {suffix && !(off && !text) && <span className="suffix">{suffix}</span>}
    </span>
  )
}
