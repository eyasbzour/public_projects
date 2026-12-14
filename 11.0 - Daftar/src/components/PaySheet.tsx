import { useState } from 'react'
import { useFmt } from '../lib/i18n'
import { payPlan } from '../lib/pay'
import { markPaid, useStore } from '../lib/store'
import type { Employee } from '../lib/types'
import { PeriodPicker, usePeriod } from './pickers/PeriodPicker'
import { Sheet } from './Sheet'
import { showToast } from './toast'
import { Segmented } from './ui'

/**
 * Marks several people's days paid, or clears their marks, after asking; closed while `kind` is null.
 * Paying covers everything owed unless asked for one period; clearing only ever covers a period.
 */
export function PaySheet({ kind, people, onClose, onDone }: { kind: 'pay' | 'unpay' | null; people: Employee[]; onClose: () => void; onDone: () => void }) {
  const state = useStore()
  const f = useFmt()
  const { t } = f
  const period = usePeriod()
  const [scope, setScope] = useState<'owed' | 'period'>('owed')
  const pay = kind === 'pay'
  const all = pay && scope === 'owed'
  const plan = kind && payPlan(kind, people, state, all ? undefined : period.period)
  const close = () => { setScope('owed'); onClose() }
  return (
    <Sheet open={!!kind} onClose={close} title={t(pay ? 'pay.markPaid' : 'pay.markUnpaid')}>
      {plan && (
        <div className="stack">
          {pay && (
            <Segmented label={t('bulk.payWhat')} value={scope} onChange={setScope}
              options={[['owed', t('bulk.allOwed')], ['period', t('bulk.byPeriod')]]} />
          )}
          {!all && <PeriodPicker state={period} />}
          <p className="confirm-text">
            {!plan.days.length ? t(!pay ? 'bulk.nothingPaid' : all ? 'bulk.nothingOwed' : 'bulk.nothingToPay')
              : t(pay ? 'bulk.payQ' : 'bulk.unpayQ', { days: f.days(plan.days.length), people: f.people(plan.people), amount: f.money(plan.amount) })}
          </p>
          {/* owed on days the period leaves out, so they are not missed */}
          {plan.outside && <p className="muted">{t('bulk.owedOutside', { days: f.days(plan.outside.days), amount: f.money(plan.outside.amount) })}</p>}
          <div className="actions">
            <span className="spacer" />
            <button type="button" className="btn btn-ghost" onClick={close}>{t('common.cancel')}</button>
            <button type="button" className="btn btn-primary" disabled={!plan.days.length} onClick={() => {
              showToast(t(pay ? 'bulk.paidDone' : 'bulk.unpaidDone', { days: f.days(plan.days.length) }), markPaid(plan.days))
              close()
              onDone()
            }}>{t(pay ? 'bulk.pay' : 'bulk.unpay')}</button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
