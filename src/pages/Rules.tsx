import type { Project, Rules as R, WeightKey } from '../engine/types'
import { defaultRules, defaultWeights } from '../engine/model'
import type { T } from '../i18n'
import { update } from '../store'
import { NumberField, Segmented } from '../ui/ui'

type Key = Exclude<keyof R, 'holidays'>
const LIMITS: [Key, number, number, 'h' | 'days' | ''][] = [
  ['minRest', 0, 24, 'h'], ['weeklyRest', 0, 72, 'h'], ['maxConsecDays', 1, 14, 'days'], ['maxConsecNights', 1, 14, ''],
  ['nightRecovery', 0, 96, 'h'], ['maxWeekHours', 8, 100, 'h'], ['extraHours', 0, 40, 'h'], ['maxWeekendsInRow', 0, 12, ''],
]

export function Rules({ p, t }: { p: Project; t: T }) {
  const set = (k: Key, n: number) => update(d => { d.rules[k] = n }, k)
  return (
    <main className="page rules">
      <header className="page-head">
        <div><h1>{t.rulesTitle}</h1></div>
        <div className="actions"><button type="button" className="btn" onClick={() => update(d => { d.rules = { ...defaultRules, holidays: d.rules.holidays }; d.weights = { ...defaultWeights } })}>{t.reset}</button></div>
      </header>
      <div className="rules-grid">
        <section>
          <h2>{t.hardTitle}</h2>
          <p className="quiet">{t.hardHint}</p>
          <ul className="settings">
            {LIMITS.map(([k, min, max, unit]) => (
              <li key={k}><div><label htmlFor={`r-${k}`}>{t.rule[k][0]}</label><p className="quiet small" id={`h-${k}`}>{t.rule[k][1]}</p></div>
                <NumberField id={`r-${k}`} hideLabel label={t.rule[k][0]} describedBy={`h-${k}`} min={min} max={max} integer={unit !== 'h'} unit={unit === 'h' ? t.h : undefined} value={p.rules[k]} onChange={n => set(k, n)} /></li>
            ))}
          </ul>
        </section>
        <div>
          <section>
            <h2>{t.softTitle}</h2>
            <p className="quiet">{t.softHint}</p>
            <ul className="settings">
              {(Object.keys(t.weight) as WeightKey[]).map(k => (
                <li key={k} className="stacked"><span>{t.weight[k][0]}</span>
                  <Segmented label={t.weight[k][0]} value={p.weights[k]} onChange={v => update(d => { d.weights[k] = v })} options={t.levels.map((l, i) => [i, l] as const)} /></li>
              ))}
            </ul>
          </section>
          <section>
            <h2>{t.payTitle}</h2>
            <p className="quiet">{t.payHint}</p>
            <div className="form-row">{(['payEvening', 'payNight', 'paySunday'] as const).map(k => <NumberField key={k} label={t[k]} unit="%" max={300} step={5} value={p.rules[k]} onChange={n => set(k, n)} />)}</div>
          </section>
        </div>
      </div>
    </main>
  )
}
