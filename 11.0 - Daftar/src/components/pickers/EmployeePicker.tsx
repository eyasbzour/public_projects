import { useFmt } from '../../lib/i18n'
import { matchesSearch, sortByName } from '../../lib/names'
import { type Employee } from '../../lib/types'
import { Picker, type Option } from './Picker'

/** Employee choice with search (name or phone). value '' means "all employees" when allowAll is set. */
export function EmployeePicker({ value, onChange, people, allowAll = false, title, className }: {
  value: string
  onChange: (id: string) => void
  people: Employee[]
  allowAll?: boolean
  title: string
  className?: string
}) {
  const { t, locale } = useFmt()
  const sorted = sortByName(people, locale)
  const byId = new Map(sorted.map((e) => [e.id, e]))
  const options: Option[] = [
    ...(allowAll ? [{ value: '', label: t('cal.all') }] : []),
    ...sorted.map((e) => ({ value: e.id, label: e.name })),
  ]
  return (
    <Picker
      value={value}
      options={options}
      onChange={onChange}
      title={title}
      className={className}
      searchable
      searchPlaceholder={t('emp.search')}
      // while searching, "All employees" is hidden and people match by name or phone
      filter={(o, q) => (o.value === '' ? false : matchesSearch(byId.get(o.value)!, q))}
    />
  )
}
