import { useEffect } from 'react'
import type { T } from './i18n'

/** The guided example: each step points at one real thing on the page it belongs to. */
const AT: { page: 'roster' | 'team' | 'analytics'; target?: string }[] = [
  { page: 'roster', target: '[data-tour="plan"]' }, { page: 'roster', target: '.board' }, { page: 'roster', target: '.cell.lid' },
  { page: 'team', target: '.people' }, { page: 'analytics', target: '.kpis' }, { page: 'roster' },
]
export const tourPage = (step: number) => AT[step].page

export function Tour({ step, t, onStep, onEnd, onOwn }: { step: number; t: T; onStep: (n: number) => void; onEnd: () => void; onOwn: () => void }) {
  const [title, body] = t.tour[step], last = step === AT.length - 1
  useEffect(() => {
    let el: Element | null = null
    // the page may still be switching when the step changes
    const h = setTimeout(() => {
      const { target } = AT[step]
      el = target ? document.querySelector(target) : null
      if (!el) { scrollTo(0, 0); return }
      el.setAttribute('data-spot', '')
      const tall = el.getBoundingClientRect().height > innerHeight * 0.4
      el.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest' })
    }, 80)
    return () => { clearTimeout(h); el?.removeAttribute('data-spot') }
  }, [step])
  return (
    <aside className="tour" aria-label={t.seeDemo}>
      <div aria-live="polite"><h2>{title}</h2><p>{body}</p></div>
      <div className="tour-nav">
        <button type="button" className="ghost" onClick={onEnd}>{last ? t.tourStay : t.tourSkip}</button>
        {last ? <button type="button" className="btn primary" onClick={onOwn}>{t.getStarted}</button>
          : step > 0 && <button type="button" className="btn primary" onClick={() => onStep(step + 1)}>{t.next}</button>}
      </div>
    </aside>
  )
}
