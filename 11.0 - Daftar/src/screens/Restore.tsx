import { Fragment, useState } from 'react'
import { useFmt } from '../lib/i18n'
import type { ReadBackup } from '../lib/backup'
import { choiceFor, mergeStates, type Choice, type Choices, type Conflict } from '../lib/merge'
import { entryMinutes, ownRate, perKey } from '../lib/pay'
import { getState, replaceState } from '../lib/store'
import { isoDate } from '../lib/dates'
import { type Employee, type Entry, type Payment, type State } from '../lib/types'
import { showToast } from '../components/toast'
import { Segmented } from '../components/ui'
import { Sheet } from '../components/Sheet'
export type Backup = Extract<ReadBackup, { ok: true }>
type Step = 'choose' | 'merge' | 'replace'

/**
 * Restoring a backup: merge it into this phone (the usual case, when both phones are in use) or
 * replace everything with it. Merging lists every place the two disagree with a switch for each,
 * defaulting to this phone's version; both ways end in a toast that can undo the whole thing.
 */
export function RestoreSheet({ backup, open, onClose }: { backup: Backup | null; open: boolean; onClose: () => void }) {
  const { t } = useFmt()
  return (
    <Sheet open={open} onClose={onClose} title={t('data.restore')}>
      {backup && <RestoreBody key={backup.savedAt + backup.entries} backup={backup} onClose={onClose} />}
    </Sheet>
  )
}

function RestoreBody({ backup, onClose }: { backup: Backup; onClose: () => void }) {
  const f = useFmt()
  const { t } = f
  const [step, setStep] = useState<Step>('choose')
  const [choices, setChoices] = useState<Choices>({})
  // this phone as it was when the backup was opened; the merge is worked out against it
  const [here] = useState<State>(getState)
  const result = mergeStates(here, backup.data, choices)
  const date = backup.savedAt ? f.date(isoDate(new Date(backup.savedAt))) : '?'

  const finish = (next: State, done: string) => {
    const before = replaceState(next)
    onClose()
    showToast(done, () => replaceState(before))
  }

  if (step === 'choose') {
    return (
      <div className="stack">
        <p className="confirm-text">
          {t('restore.from', { date })}{'\n'}{t('data.counts', { emps: backup.employees, entries: backup.entries })}
        </p>
        <button type="button" className="restore-option is-main" onClick={() => setStep('merge')}>
          <span className="restore-option-title">{t('restore.merge')}</span>
          <span className="restore-option-hint">{t('restore.mergeHint')}</span>
        </button>
        <button type="button" className="restore-option" onClick={() => setStep('replace')}>
          <span className="restore-option-title">{t('restore.replace')}</span>
          <span className="restore-option-hint">{t('restore.replaceHint')}</span>
        </button>
      </div>
    )
  }

  if (step === 'replace') {
    return (
      <div className="stack">
        <p className="confirm-text">{t('data.restoreConfirm', { date })}</p>
        <div className="actions">
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={() => setStep('choose')}>{t('common.back')}</button>
          <button type="button" className="btn btn-destructive" onClick={() => finish(backup.data, t('data.restored'))}>{t('restore.replace')}</button>
        </div>
      </div>
    )
  }

  const { added, conflicts } = result
  const nothing = !added.people && !added.days && !added.paid && !conflicts.length
  return (
    <div className="stack">
      <p className="confirm-text">
        {nothing ? t('restore.nothingNew') : t('restore.adds', { people: added.people, days: added.days, paid: added.paid })}
      </p>
      {conflicts.length > 0 && (
        <>
          <p className="field-label">{t('restore.differ', { n: conflicts.length })}</p>
          <ul className="conflicts">
            {conflicts.map((c) => (
              <ConflictCard key={c.id} c={c} choice={choiceFor(c, choices)} onChoose={(v) => setChoices((x) => ({ ...x, [c.id]: v }))} />
            ))}
          </ul>
        </>
      )}
      <div className="actions">
        <span className="spacer" />
        <button type="button" className="btn btn-ghost" onClick={() => setStep('choose')}>{t('common.back')}</button>
        <button type="button" className="btn btn-primary" disabled={nothing} onClick={() => finish(result.state, t('data.merged'))}>
          {t('restore.doMerge')}
        </button>
      </div>
    </div>
  )
}

function ConflictCard({ c, choice, onChoose }: { c: Conflict; choice: Choice; onChoose: (v: Choice) => void }) {
  const f = useFmt()
  const { t } = f

  const { settings } = getState() // this phone's pay type decides which own amount to show
  // each piece in its own <bdi>: a Latin name, a phone number and Arabic words keep their own
  // direction, and the pieces line up in the page's order
  const person = (p: Employee) => [
    p.name,
    p.phone || t('restore.noPhone'),
    ownRate(p, settings) != null ? t(perKey(settings), { rate: f.money(ownRate(p, settings)!) }) : t('restore.defaultRate'),
  ]
  const day = (list: Entry[], paid?: Payment) => [
    // each one isolated in the reading direction, as in the days list
    list.map((e) => `${f.dir === 'rtl' ? '\u2067' : '\u2066'}${f.entry(e)}\u2069`).join('  '),
    // a plain hours figure is its own total; start and end times get their sum
    ...(list.some((e) => e.hours == null) ? [f.hm(list.reduce((n, e) => n + entryMinutes(e), 0))] : []),
    ...(paid ? [t('sum.paid')] : []),
  ]
  const parts = (list: string[]) => list.map((x, i) => <Fragment key={i}>{i > 0 && ' · '}<bdi>{x}</bdi></Fragment>)

  if (c.kind === 'match') {
    return (
      <li className="conflict">
        <p className="conflict-title">{t('restore.matchQ', { name: c.name })}</p>
        <Segmented value={choice as 'same' | 'separate'} onChange={onChoose} options={[['same', t('restore.same')], ['separate', t('restore.separate')]]} />
      </li>
    )
  }
  if (c.kind === 'deleted') {
    return (
      <li className="conflict">
        <p className="conflict-title">{c.entry ? parts([c.name, f.day(c.entry.date)]) : c.name}</p>
        <p className="conflict-note">{t(c.by === 'theirs' ? 'restore.deletedTheirs' : 'restore.deletedMine')}</p>
        {c.entry && <p className="conflict-entry num">{parts(day([c.entry]))}</p>}
        <Segmented value={choice as 'keep' | 'remove'} onChange={onChoose} options={[['keep', t('restore.keep')], ['remove', t('restore.remove')]]} />
      </li>
    )
  }
  const later = (side: 'mine' | 'theirs') => c.newer === side && <span className="tag">{t('restore.newer')}</span>
  const [title, mine, theirs] = c.kind === 'person'
    ? [t('restore.personQ', { name: c.mine.name }), person(c.mine), person(c.theirs)]
    : [parts([c.name, f.day(c.date)]), day(c.mine, c.minePaid), day(c.theirs, c.theirsPaid)]
  return (
    <li className="conflict">
      <p className="conflict-title">{title}</p>
      <dl className="conflict-sides">
        <div className={choice === 'mine' ? 'is-chosen' : undefined}><dt>{t('restore.mine')}{later('mine')}</dt><dd className="num">{parts(mine)}</dd></div>
        <div className={choice === 'theirs' ? 'is-chosen' : undefined}><dt>{t('restore.theirs')}{later('theirs')}</dt><dd className="num">{parts(theirs)}</dd></div>
      </dl>
      <Segmented value={choice as 'mine' | 'theirs'} onChange={onChoose} options={[['mine', t('restore.mine')], ['theirs', t('restore.theirs')]]} />
    </li>
  )
}
