import { useState } from 'react'
import { CaretDownIcon, CheckIcon } from '@phosphor-icons/react'
import { useFmt } from '../../lib/i18n'
import { SearchField } from '../ui'
import { Sheet } from '../Sheet'
export type Option = { value: string; label: string }

/**
 * Replaces a native <select>: a field-like button that opens a bottom sheet listing the options.
 * Long lists (or searchable ones) get a search box pinned above the scrolling list.
 */
export function Picker({ value, options, onChange, title, searchable, filter, searchPlaceholder, className = '' }: {
  value: string
  options: Option[]
  onChange: (value: string) => void
  title: string
  /** defaults to "more than 8 options" */
  searchable?: boolean
  /** how an option matches the search text; defaults to its label */
  filter?: (option: Option, query: string) => boolean
  searchPlaceholder?: string
  className?: string
}) {
  const { t } = useFmt()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const withSearch = searchable ?? options.length > 8
  const matches = filter ?? ((o: Option, query: string) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
  const shown = q.trim() ? options.filter((o) => matches(o, q)) : options
  const selected = options.find((o) => o.value === value)
  const pick = (v: string) => {
    onChange(v)
    setOpen(false)
  }

  const toolbar = withSearch && (
    <div className="picker-search">
      {/* a long list opens with the keyboard ready; a short one stays fully visible */}
      <SearchField value={q} onChange={setQ} placeholder={searchPlaceholder ?? t('common.search')} autoFocus={options.length > 8} />
    </div>
  )

  return (
    <>
      <button type="button" className={`picker ${className}`} aria-haspopup="dialog" onClick={() => { setQ(''); setOpen(true) }}>
        <span dir="auto">{selected?.label ?? ''}</span>
        <CaretDownIcon size={18} aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title} toolbar={toolbar}>
        <ul className="picker-list" role="listbox" aria-label={title}>
          {shown.map((o) => (
            <li key={o.value}>
              <button type="button" role="option" aria-selected={o.value === value} onClick={() => pick(o.value)}>
                <span dir="auto">{o.label}</span>
                {o.value === value && <CheckIcon size={20} weight="bold" />}
              </button>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="muted pad">{t('emp.noMatch', { q: q.trim() })}</p>}
      </Sheet>
    </>
  )
}
