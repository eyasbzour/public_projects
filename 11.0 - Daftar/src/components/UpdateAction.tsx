import { useFmt } from '../lib/i18n'
import { installUpdate, type UpdateState } from '../lib/update'

/** Update button for an available release; turns into a progress readout while downloading. */
export function UpdateAction({ state }: { state: UpdateState }) {
  const { t } = useFmt()
  if (state.status === 'downloading') {
    const pct = Math.round(state.progress * 100)
    return (
      <span className="upd-progress num" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        {t('upd.downloading', { p: pct })}
      </span>
    )
  }
  if (state.status !== 'available') return null
  return <button className="btn btn-primary btn-small" onClick={() => void installUpdate()}>{t('upd.install')}</button>
}

/** What went wrong with an update, with the phone's own words after it. */
export function updateError(state: UpdateState, t: ReturnType<typeof useFmt>['t']) {
  if (state.status !== 'available' || !state.error) return null
  const text = state.error === 'download' ? t('upd.downloadFailed') : t('upd.installFailed')
  return state.detail ? `${text} (${state.detail})` : text
}

/** Once the installer has the file: Android may first ask to allow installs from Daftar. */
export function updateHint(state: UpdateState, t: ReturnType<typeof useFmt>['t']) {
  return state.status === 'available' && !state.error && state.opened ? t('upd.installHint') : null
}
