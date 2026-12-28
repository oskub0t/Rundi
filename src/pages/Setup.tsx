import { useEffect, useRef, useState } from 'react'
import type { Lang, Project } from '../engine/types'
import type { T } from '../i18n'
import { removeCurrent, update } from '../store'
import { Dialog, Icon, NumberField, Segmented } from '../ui/ui'
import { AddPeople, AddShift, Crew, Hours, Kind, Palette, Week, type Brush, Enough, PeriodFields, ShiftFields, TimeOffList } from './parts'

/** Three questions, one screen each. Everything else has a sensible default and lives in Settings. */
export function Setup({ p, step, t, lang, onDone }: { p: Project; step: number; t: T; lang: Lang; onDone: () => void }) {
  const [asking, setAsking] = useState(false)
  const [brush, setBrush] = useState<Brush>(-2)
  const head = useRef<HTMLHeadingElement>(null), first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } scrollTo(0, 0); head.current?.focus({ preventScroll: true }) }, [step])
  const go = (n: number) => update(d => { d.setup = n })
  const weekend = p.shifts.some(s => s.need[5] > 0 || s.need[6] > 0)
  const [title, body] = t.setup[step]
  return (
    <main className="page setup">
      <div className="steps" aria-hidden="true">{t.setup.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      <header><p className="quiet small">{t.stepOf(step + 1, t.setup.length)}</p><h1 ref={head} tabIndex={-1}>{title}</h1><p className="sub">{body}</p></header>

      {step === 0 && (
        <>
          <Kind p={p} t={t} />
          <ul className="cards">{p.shifts.map(s => <li key={s.id} className="card"><ShiftFields s={s} p={p} t={t} lang={lang} /></li>)}</ul>
          <AddShift p={p} t={t} />
          {!p.open && <div className="ask"><p><b>{t.weekends}</b></p><Segmented label={t.weekends} value={weekend ? 1 : 0} options={[[1, t.yes], [0, t.no]] as const}
            onChange={v => update(d => { for (const s of d.shifts) { const n = Math.max(...s.need, 1); s.need[5] = s.need[6] = v ? n : 0 } })} /></div>}
        </>
      )}
      {step === 1 && (
        <>
          {!p.open && <Crew p={p} t={t} />}
          <AddPeople p={p} t={t} />
          {p.employees.length > 0 && (
            <>
              <div className="weeks-list">
              <Palette brush={brush} onChange={setBrush} t={t} />
              <ul className="crew" aria-label={t.teamTitle}>
                {p.employees.map(e => (
                  <li key={e.id}><span className="crew-name">{e.name}</span>
                    {e.hours !== null && <NumberField hideLabel label={`${e.name}, ${t.hoursWeek}`} unit={t.perWeek} max={60} step={0.5} value={e.hours} onChange={n => update(d => { const x = d.employees.find(q => q.id === e.id)!; x.hours = n; if ((x.hoursMax ?? 0) <= n) x.hoursMax = null }, `h${e.id}`)} />}
                    <button type="button" className="ghost square" aria-label={`${t.remove}: ${e.name}`} onClick={() => update(d => { d.employees = d.employees.filter(x => x.id !== e.id) })}><Icon name="close" /></button>
                    <Week e={e} p={p} t={t} lang={lang} brush={brush} /></li>
                ))}
              </ul>
              </div>
              <Hours p={p} t={t} />
              <Enough p={p} t={t} lang={lang} />
            </>
          )}
        </>
      )}
      {step === 2 && (
        <>
          <PeriodFields p={p} t={t} lang={lang} />
          <section><h2>{t.timeOff}</h2><TimeOffList p={p} t={t} lang={lang} /></section>
        </>
      )}

      <div className="setup-nav">
        <button type="button" className="btn" onClick={() => (step ? go(step - 1) : p.employees.length ? setAsking(true) : removeCurrent())}>{step ? t.back : t.cancel}</button>
        <button type="button" className="btn primary" disabled={step === 1 && !p.employees.length} onClick={() => (step < 2 ? go(step + 1) : onDone())}>{step < 2 ? t.next : t.make}</button>
      </div>
      {asking && <Dialog title={t.quitAsk} onClose={() => setAsking(false)}><div className="dialog-actions"><button type="button" className="btn danger" onClick={() => removeCurrent()}>{t.quit}</button><button type="button" className="btn primary" onClick={() => setAsking(false)}>{t.keepGoing}</button></div></Dialog>}
    </main>
  )
}
