import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowClockwiseIcon } from '@phosphor-icons/react'
import { useFmt } from '../lib/i18n'
import type { Feature } from '../lib/news'
import { AutoOutDemo, BackupsDemo, RemindDemo, ReportDemo, WidgetDemo, WidgetOutDemo } from './demos'
import { Sheet } from './Sheet'

const DEMOS: Record<Feature, () => ReactNode> = {
  widgetOut: WidgetOutDemo,
  widget: WidgetDemo,
  autoOut: AutoOutDemo,
  remind: RemindDemo,
  backups: BackupsDemo,
  bizName: ReportDemo,
}

/** What an update added: one feature a page, acted out, to swipe or step through. */
export function WhatsNew({ open, features, onClose }: { open: boolean; features: Feature[]; onClose: () => void }) {
  const { t } = useFmt()
  return (
    <Sheet open={open} onClose={onClose} title={t('news.title')}>
      <Pages features={features} onClose={onClose} />
    </Sheet>
  )
}

function Pages({ features, onClose }: { features: Feature[]; onClose: () => void }) {
  const { t } = useFmt()
  const pages = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(0)
  // a demo starts over each time it is played again, or its page is come back to
  const [plays, setPlays] = useState(0)

  useEffect(() => {
    const root = pages.current!
    const seen = new IntersectionObserver((hits) => {
      for (const h of hits) if (h.isIntersecting) { setNow([...root.children].indexOf(h.target)); setPlays((n) => n + 1) }
    }, { root, threshold: 0.6 })
    for (const page of root.children) seen.observe(page)
    return () => seen.disconnect()
  }, [])

  const last = now === features.length - 1
  const next = () => (last ? onClose() : pages.current!.children[now + 1].scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' }))
  return (
    <div className="news">
      <div ref={pages} className="news-pages" data-no-drag>
        {features.map((id, i) => {
          const Demo = DEMOS[id]
          return (
            <section key={id} className={`news-page${i === now ? ' is-now' : ''}`} inert={i !== now}>
              <div className="news-stage" aria-hidden><Demo key={i === now ? plays : 'waiting'} /></div>
              <h3>{t(`news.${id}`)}</h3>
              <p className="muted">{t(`news.${id}Text`)}</p>
            </section>
          )
        })}
      </div>
      <div className="news-foot">
        <button className="icon-btn" aria-label={t('news.replay')} onClick={() => setPlays((n) => n + 1)}><ArrowClockwiseIcon size={20} /></button>
        <span className="news-dots" role="status" aria-label={t('guide.step', { i: now + 1, n: features.length })}>
          {features.map((id, i) => <i key={id} className={i === now ? 'is-now' : undefined} />)}
        </span>
        <button className="btn btn-primary" onClick={next}>{last ? t('common.done') : t('common.next')}</button>
      </div>
    </div>
  )
}
