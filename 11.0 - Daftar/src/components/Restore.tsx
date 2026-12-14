import { Fragment, useEffect, useRef, useState } from 'react'
import { CaretRightIcon, UploadSimpleIcon } from '@phosphor-icons/react'
import { useFmt, type Fmt } from '../lib/i18n'
import { listAutoBackups, readAutoBackup, type AutoBackup } from '../lib/autobackup'
import { readBackup, type ReadBackup } from '../lib/backup'
import { choiceFor, mergeStates, type Choice, type Choices, type Conflict } from '../lib/merge'
import { entryMinutes, ownRate, perKey } from '../lib/pay'
import { getState, replaceState, useStore } from '../lib/store'
import { isoDate, nowHM } from '../lib/dates'
import { type Employee, type Entry, type Payment, type State } from '../lib/types'
import { showToast } from './toast'
import { Segmented } from './ui'
import { Sheet } from './Sheet'

type Backup = Extract<ReadBackup, { ok: true }>
type Step = 'choose' | 'merge' | 'replace'

/** The automatic backups on this phone, newest first; none on the web version. `failed` when they can't be read. */
export function useAutoBackups() {
  const [found, setFound] = useState<{ autos: AutoBackup[]; failed: boolean }>({ autos: [], failed: false })
  useEffect(() => { listAutoBackups().then((autos) => setFound({ autos, failed: false }), () => setFound({ autos: [], failed: true })) }, [])
  return found
}

/** "13 Dec 2026 · 8:15 AM" */
export const backupTime = (f: Fmt, a: AutoBackup) => `${f.date(isoDate(new Date(a.at)))} · ${f.time(nowHM(new Date(a.at)))}`

/**
 * Restoring a backup: pick a saved file or an automatic copy, then merge it into this phone (the usual case, when both phones are in use) or
 * replace everything with it. Merging lists every place the two disagree with a switch for each,
 * defaulting to this phone's version; both ways end in a toast that can undo the whole thing.
 */
export function RestoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useFmt()
  const here = useStore() // as it is now: a clock-out from the widget can arrive while this is open
  return (
    <Sheet open={open} onClose={onClose} title={t('data.restore')}>
      <RestoreSteps here={here} onClose={onClose} />
    </Sheet>
  )
}

/** Its own component so that every opening starts from the pick: a closed sheet drops its content. */
function RestoreSteps({ here, onClose }: { here: State; onClose: () => void }) {
  const [backup, setBackup] = useState<Backup | null>(null)
  return backup ? <RestoreBody here={here} backup={backup} onBack={() => setBackup(null)} onClose={onClose} /> : <RestorePick onPick={setBackup} />
}

function RestorePick({ onPick }: { onPick: (b: Backup) => void }) {
  const f = useFmt()
  const { t } = f
  const picker = useRef<HTMLInputElement>(null)
  const { autos, failed } = useAutoBackups()
  const [error, setError] = useState('')

  const pick = async (read: () => Promise<ReadBackup>) => {
    setError('')
    try {
      const backup = await read()
      if (backup.ok) onPick(backup)
      else setError(t(`data.${backup.error}`))
    } catch { setError(t('data.readFailed')) }
  }

  return (
    <div className="stack">
      <button type="button" className="btn btn-secondary" onClick={() => picker.current?.click()}>
        <UploadSimpleIcon size={18} aria-hidden />{t('data.chooseFile')}
      </button>
      {/* no accept filter: Android file pickers often report .json as a generic file and grey it out */}
      <input
        ref={picker} type="file" hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void pick(async () => readBackup(await file.text()))
          e.target.value = ''
        }}
      />
      {error && <span className="field-error" role="alert">{error}</span>}
      {failed && <span className="field-error" role="alert">{t('data.autoFailed')}</span>}
      {autos.length > 0 && (
        <div className="auto-backups">
          <h3 className="field-label">{t('data.autoTitle')}</h3>
          <p className="field-hint">{t('data.autoHint')}</p>
          <ul className="list">
            {autos.map((a) => (
              <li key={a.name}>
                <button type="button" className="entry-row num" onClick={() => void pick(() => readAutoBackup(a.name))}>
                  <span className="spacer">{backupTime(f, a)}</span>
                  <CaretRightIcon size={18} className="flip muted" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function RestoreBody({ here, backup, onBack, onClose }: { here: State; backup: Backup; onBack: () => void; onClose: () => void }) {
  const f = useFmt()
  const { t } = f
  const [step, setStep] = useState<Step>('choose')
  const [choices, setChoices] = useState<Choices>({})
  const result = mergeStates(here, backup.data, choices)
  const date = backup.savedAt ? f.date(isoDate(new Date(backup.savedAt))) : '?'

  const finish = (next: State, done: string) => {
    const undo = replaceState(next)
    onClose()
    showToast(done, undo)
  }

  if (step === 'choose') {
    const what = <p className="confirm-text">{t('restore.from', { date })}{'\n'}{t('data.counts', { emps: backup.employees, entries: backup.entries })}</p>
    // a new phone: nothing here to merge with or lose, so there is nothing to choose either
    if (!here.employees.length && !here.entries.length) {
      return (
        <div className="stack">
          {what}
          <div className="actions">
            <span className="spacer" />
            <button type="button" className="btn btn-ghost" onClick={onBack}>{t('common.back')}</button>
            <button type="button" className="btn btn-primary" onClick={() => finish(backup.data, t('data.restored'))}>{t('data.restore')}</button>
          </div>
        </div>
      )
    }
    return (
      <div className="stack">
        {what}
        <button type="button" className="restore-option is-main" onClick={() => setStep('merge')}>
          <span className="restore-option-title">{t('restore.merge')}</span>
          <span className="restore-option-hint">{t('restore.mergeHint')}</span>
        </button>
        <button type="button" className="restore-option" onClick={() => setStep('replace')}>
          <span className="restore-option-title">{t('restore.replace')}</span>
          <span className="restore-option-hint">{t('restore.replaceHint')}</span>
        </button>
        <div className="actions">
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onBack}>{t('common.back')}</button>
        </div>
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
