import type { Employee, Entry, Payment, State, Tombstone } from './types'

/**
 * Merging a backup into the phone's own data: everything the phone lacks is added, and wherever
 * the two disagree the person chooses. A choice changes which questions remain (two people who
 * stay apart have no days in common), so `mergeStates` is simply run again after every choice:
 * it returns the merged data for the choices so far and the questions those choices leave.
 *
 * Deletions travel too: each phone keeps a note of what it deleted and when, and the merge deletes
 * the same thing on the other side, unless that side changed it after the deletion; then it asks.
 * Records carry the time they were last saved, so where the two differ the newer one is suggested.
 */

/** 'mine' keeps this phone's version, 'theirs' takes the backup's. For a name match: same or
 * separate. For something deleted on one side and changed on the other: keep or remove. */
export type Choice = 'mine' | 'theirs' | 'same' | 'separate' | 'keep' | 'remove'
export type Choices = Record<string, Choice>

export type Conflict =
  /** someone with this name is on both phones but was added separately: one person or two? */
  | { id: string; kind: 'match'; name: string }
  /** one person whose name, phone or rate differs; `newer` is the side saved last, when known */
  | { id: string; kind: 'person'; mine: Employee; theirs: Employee; newer?: Side }
  /** one person's day, logged differently on each phone (with each side's paid mark, if any) */
  | { id: string; kind: 'day'; name: string; date: string; mine: Entry[]; theirs: Entry[]; minePaid?: Payment; theirsPaid?: Payment; newer?: Side }
  /** deleted on one side (`by`) but changed on the other afterwards: a person, or one entry of a day */
  | { id: string; kind: 'deleted'; by: Side; name: string; entry?: Entry }

export type Side = 'mine' | 'theirs'

export type MergeResult = {
  state: State
  conflicts: Conflict[]
  added: { people: number; days: number; paid: number }
}

/** The default for a question nobody has answered: same person, keep what was changed after it
 * was deleted, and otherwise the version saved last (this phone's when that isn't known). */
export const choiceFor = (c: Conflict, choices: Choices): Choice =>
  choices[c.id] ?? (c.kind === 'match' ? 'same' : c.kind === 'deleted' ? 'keep' : c.newer ?? 'mine')

const norm = (s: string) => s.trim().toLocaleLowerCase()
const dayKey = (empId: string, date: string) => `${empId} ${date}`
const sig = (list: Entry[]) => list.map((e) => `${e.start ?? ''}|${e.end ?? ''}|${e.hours ?? ''}`).sort().join(',')

/** The side saved later, if both sides say when they were saved and the times differ. */
function newer(mine: (string | undefined)[], theirs: (string | undefined)[]): Side | undefined {
  const last = (list: (string | undefined)[]) => list.reduce<string>((a, b) => (b && b > a ? b : a), '')
  const [m, t] = [last(mine), last(theirs)]
  return m && t && m !== t ? (m > t ? 'mine' : 'theirs') : undefined
}

/** Deletion notes by "kind id", with when it happened. */
const notes = (list: Tombstone[] = []) => new Map(list.map((d) => [`${d.kind} ${d.id}`, d.at]))

function byDay(list: Entry[]) {
  const days = new Map<string, Entry[]>()
  for (const e of list) days.set(dayKey(e.empId, e.date), [...(days.get(dayKey(e.empId, e.date)) ?? []), e])
  return days
}

export function mergeStates(mine: State, theirs: State, choices: Choices = {}, newId = () => crypto.randomUUID()): MergeResult {
  const conflicts: Conflict[] = []
  const ask = <C extends Conflict>(c: C) => { conflicts.push(c); return choiceFor(c, choices) }

  // --- deletions on the other side, applied before anything is compared. Something saved after
  // it was deleted there (for a person: they or any of their time) asks whether to keep it.
  const mineGone = notes(mine.deleted), theirsGone = notes(theirs.deleted)
  const applyDeletions = (s: State, gone: Map<string, string>, by: Side, tag: string): State => {
    const touched = (empId: string) => [s.employees.find((e) => e.id === empId)?.updatedAt, ...s.entries.filter((e) => e.empId === empId).map((e) => e.updatedAt)]
      .reduce<string>((a, b) => (b && b > a ? b : a), '')
    const employees = s.employees.filter((e) => {
      const at = gone.get(`employee ${e.id}`)
      return !at || (touched(e.id) > at && ask({ id: `deleted:${tag}:${e.id}`, kind: 'deleted', by, name: e.name }) === 'keep')
    })
    const kept = new Set(employees.map((e) => e.id))
    const entries = s.entries.filter((e) => {
      if (!kept.has(e.empId)) return false
      const at = gone.get(`entry ${e.id}`)
      if (!at) return true
      const name = s.employees.find((p) => p.id === e.empId)!.name
      return (e.updatedAt ?? '') > at && ask({ id: `deleted:${tag}:${e.id}`, kind: 'deleted', by, name, entry: e }) === 'keep'
    })
    return { ...s, employees, entries, paid: s.paid.filter((p) => kept.has(p.empId)) }
  }
  // the backup's deletions on this phone, and this phone's on the backup
  mine = applyDeletions(mine, theirsGone, 'theirs', 'mine')
  theirs = applyDeletions(theirs, mineGone, 'mine', 'theirs')

  // --- people: the same id is the same person; a same name added separately asks
  const people = [...mine.employees]
  const map = new Map<string, string>() // backup id -> id in the merged data
  const matched = new Set<string>()
  const theirIds = new Set(theirs.employees.map((e) => e.id))
  let addedPeople = 0
  for (const t of theirs.employees) {
    let m = mine.employees.find((e) => e.id === t.id)
    if (!m) {
      const twin = mine.employees.find((e) => !matched.has(e.id) && !theirIds.has(e.id) && norm(e.name) === norm(t.name))
      if (twin && ask({ id: `match:${t.id}`, kind: 'match', name: twin.name }) === 'same') m = twin
    }
    if (m) {
      matched.add(m.id)
      map.set(t.id, m.id)
      const differs = m.name !== t.name || (m.phone ?? '') !== (t.phone ?? '') || m.rate !== t.rate || m.dayRate !== t.dayRate
      if (differs && ask({ id: `person:${m.id}`, kind: 'person', mine: m, theirs: t, newer: newer([m.updatedAt], [t.updatedAt]) }) === 'theirs') {
        const at = people.findIndex((e) => e.id === m!.id)
        people[at] = { ...t, id: m.id }
      }
    } else {
      people.push(t)
      map.set(t.id, t.id)
      addedPeople++
    }
  }
  const nameOf = (id: string) => people.find((e) => e.id === id)?.name ?? ''

  // --- days: a day only in the backup is added; a day both have, logged differently, asks
  const theirEntries = theirs.entries.filter((e) => map.has(e.empId)).map((e) => ({ ...e, empId: map.get(e.empId)! }))
  // a paid mark taken off on the other side after it was made is taken off here too, and the other
  // way round: no question, the later of the two wins
  const theirKey = (key: string) => { const [empId, date] = key.split(' '); return dayKey(map.get(empId) ?? empId, date) }
  const unpaidThere = new Map([...theirsGone].filter(([k]) => k.startsWith('paid ')).map(([k, at]) => [theirKey(k.slice(5)), at]))
  const laterThan = (at: string | undefined, mark: Payment) => at != null && at >= mark.at
  const minePaid = mine.paid.filter((p) => !laterThan(unpaidThere.get(dayKey(p.empId, p.date)), p))
  const theirPaid = theirs.paid.filter((p) => map.has(p.empId)).map((p) => ({ ...p, empId: map.get(p.empId)! }))
    .filter((p) => !laterThan(mineGone.get(`paid ${dayKey(p.empId, p.date)}`), p))
  const minePaidAt = new Map(minePaid.map((p) => [dayKey(p.empId, p.date), p]))
  const theirPaidAt = new Map(theirPaid.map((p) => [dayKey(p.empId, p.date), p]))
  const mineDays = byDay(mine.entries)
  let entries = [...mine.entries]
  const ids = new Set(entries.map((e) => e.id))
  // an entry keeps its id unless that id is already taken here (it was moved on one phone)
  const add = (list: Entry[]) => list.forEach((e) => {
    const id = ids.has(e.id) ? newId() : e.id
    ids.add(id)
    entries.push({ ...e, id })
  })
  // days where a question was answered: the chosen side's paid state comes with it, as it is
  const tookTheirs = new Set<string>()
  const keptMine = new Set<string>()
  let addedDays = 0
  for (const [key, list] of byDay(theirEntries)) {
    const here = mineDays.get(key)
    if (!here) {
      add(list)
      addedDays++
      continue
    }
    if (sig(here) === sig(list)) continue
    const { empId, date } = list[0]
    const pick = ask({
      id: `day:${key}`, kind: 'day', name: nameOf(empId), date, mine: here, theirs: list,
      minePaid: minePaidAt.get(key), theirsPaid: theirPaidAt.get(key),
      newer: newer(here.map((e) => e.updatedAt), list.map((e) => e.updatedAt)),
    })
    if (pick === 'theirs') {
      const gone = new Set(here.map((e) => e.id))
      entries = entries.filter((e) => !gone.has(e.id))
      add(list)
      tookTheirs.add(key)
    } else keptMine.add(key)
  }

  // --- paid marks: paid on either phone means paid (the money changed hands), and where both
  // marked a day the later mark wins; a day someone chose a side for keeps that side's mark
  const paid = new Map(minePaid.map((p) => [dayKey(p.empId, p.date), p]))
  for (const key of tookTheirs) paid.delete(key)
  for (const p of theirPaid) {
    const key = dayKey(p.empId, p.date)
    if (keptMine.has(key)) continue
    const here = paid.get(key)
    if (!here || p.at > here.at) paid.set(key, p)
  }
  // a mark for a day with no time left would sit unseen and mark the day paid if logged again
  const worked = new Set(entries.map((e) => dayKey(e.empId, e.date)))
  const marks = [...paid.entries()].filter(([key]) => worked.has(key)).map(([, p]) => p)

  // --- deletion notes from both sides, the later of two for the same thing, minus notes for
  // whatever the merge kept (changed after it was deleted, or paid again since)
  const alive = new Set([
    ...people.map((e) => `employee ${e.id}`),
    ...entries.map((e) => `entry ${e.id}`),
    ...marks.map((p) => `paid ${dayKey(p.empId, p.date)}`),
  ])
  const deleted = new Map<string, Tombstone>()
  for (const d of [...(mine.deleted ?? []), ...(theirs.deleted ?? []).map((d) => (d.kind === 'paid' ? { ...d, id: theirKey(d.id) } : d))]) {
    const key = `${d.kind} ${d.id}`
    const prev = deleted.get(key)
    if (!alive.has(key) && (!prev || d.at > prev.at)) deleted.set(key, d)
  }

  return {
    state: { settings: mine.settings, employees: people, entries, paid: marks, deleted: [...deleted.values()] },
    conflicts,
    added: { people: addedPeople, days: addedDays, paid: marks.filter((p) => !minePaidAt.has(dayKey(p.empId, p.date))).length },
  }
}
