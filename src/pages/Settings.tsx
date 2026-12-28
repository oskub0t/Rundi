import { useState } from 'react'
import type { Lang, Project, Rules as R, WeightKey } from '../engine/types'
import { daysOf, defaultRules, defaultWeights } from '../engine/model'
import { holidayOn, toDay } from '../engine/dates'
import { fmtDate, type T } from '../i18n'
import { update } from '../store'
import { Icon, More, NumberField, Segmented } from '../ui/ui'
import { AddShift, editShift, Enough, Hours, PeriodFields, ShiftFields } from './parts'

type Key = Exclude<keyof R, 'holidays'>
const LIMITS: [Key, number, number, 'h' | ''][] = [
  ['minRest', 0, 24, 'h'], ['weeklyRest', 0, 72, 'h'], ['maxConsecDays', 1, 14, ''], ['maxConsecNights', 1, 14, ''],
  ['nightRecovery', 0, 96, 'h'], ['maxWeekHours', 8, 100, 'h'], ['extraHours', 0, 40, 'h'], ['maxWeekendsInRow', 0, 12, ''],
]

export function Settings({ p, t, lang }: { p: Project; t: T; lang: Lang }) {
  const set = (k: Key, n: number) => update(d => { d.rules[k] = n }, k)
  const holidays = daysOf(p).flatMap(iso => { const h = holidayOn(toDay(iso)); return h ? [`${h[lang]} ${fmtDate(lang, iso)}`] : [] })
  return (
    <main className="page settings-page">
      <header className="page-head"><div><h1>{t.settingsTitle}</h1></div></header>
      <section><h2>{t.period}</h2><PeriodFields p={p} t={t} lang={lang} /></section>
      <section>
        <h2>{t.shiftTypes}</h2>
        <Enough p={p} t={t} lang={lang} />
        <ul className="cards">{p.shifts.map(s => {
          const clash = p.shifts.some(x => x.id !== s.id && x.letter[lang].toUpperCase() === s.letter[lang].toUpperCase())
          return (
            <li key={s.id} className="card">
              <ShiftFields s={s} p={p} t={t} lang={lang} />
              <More title={t.shiftMore}>
                <fieldset className="need"><legend>{p.open ? t.places : t.perDay}</legend><p className="quiet small">{t.perDayHint}</p>
                  {t.weekdays.map((wd, d) => <div key={d} className="need-day"><span aria-hidden="true">{t.weekdaysLong[d]}</span><NumberField hideLabel integer label={`${s.name[lang]}, ${t.weekdaysLong[d]}`} max={p.open ? 99 : s.max} value={s.need[d]} onChange={n => editShift(s.id, x => { x.need[d] = n; if (p.open) x.max = Math.max(1, ...x.need) }, `need${wd}`)} /></div>)}
                </fieldset>
                <div className="pair">
                  <NumberField label={t.brk} unit={t.min} integer max={180} step={15} value={s.unpaidBreak} onChange={n => editShift(s.id, x => { x.unpaidBreak = Math.min(n, x.duration - 30) }, 'brk')} />
                  <label className="field"><span className="label">{t.letter}</span><input name={`l-${s.id}`} autoComplete="off" maxLength={2} value={s.letter[lang]} aria-invalid={clash || !s.letter[lang]} onChange={e => editShift(s.id, x => { x.letter[lang] = e.target.value.toUpperCase().trim() }, 'letter')} /></label>
                  {p.skills.map(k => <NumberField key={k} label={`${t.needSkill}: ${k}`} integer max={99} value={s.skills[k] ?? 0} onChange={n => editShift(s.id, x => { if (n) x.skills[k] = n; else delete x.skills[k] }, `sk${k}`)} />)}
                </div>
              </More>
              {clash && <p className="bad small" role="status">{t.sameLetter}</p>}
            </li>
          )
        })}</ul>
        <AddShift p={p} t={t} />
      </section>

      <section className="folds">
        <h2>{t.moreSettings}</h2>
        <More title={t.hoursTitle}><Hours p={p} t={t} /></More>
        <More title={t.nav.rules}>
          <p className="quiet">{p.employees.some(e => e.self) ? `${t.rulesStaffOnly} ` : ''}{t.hardHint}</p>
          <ul className="settings">{LIMITS.map(([k, min, max, unit]) => (
            <li key={k}><div><label htmlFor={`r-${k}`}>{t.rule[k][0]}</label><p className="quiet small" id={`h-${k}`}>{t.rule[k][1]}</p></div>
              <NumberField id={`r-${k}`} hideLabel label={t.rule[k][0]} describedBy={`h-${k}`} min={min} max={max} integer={unit !== 'h'} unit={unit === 'h' ? t.h : undefined} value={p.rules[k]} onChange={n => set(k, n)} /></li>
          ))}</ul>
          <button type="button" className="btn" onClick={() => update(d => { d.rules = { ...defaultRules, holidays: d.rules.holidays }; d.weights = { ...defaultWeights } })}>{t.reset}</button>
        </More>
        <More title={t.softTitle}>
          <p className="quiet">{t.softHint}</p>
          <ul className="settings">{(Object.keys(t.weight) as WeightKey[]).map(k => (
            <li key={k} className="stacked"><span>{t.weight[k][0]}</span><Segmented label={t.weight[k][0]} value={p.weights[k]} onChange={v => update(d => { d.weights[k] = v })} options={t.levels.map((l, i) => [i, l] as const)} /></li>
          ))}</ul>
        </More>
        <More title={t.holTitle}>
          <Segmented label={t.holTitle} value={p.rules.holidays} onChange={v => update(d => { d.rules.holidays = v })} options={(['sunday', 'normal', 'closed'] as const).map(k => [k, t.hol[k]] as const)} />
          {holidays.length > 0 && <p className="quiet">{t.holThis}: {holidays.join(', ')}</p>}
        </More>
        <More title={t.exTitle}><Exceptions p={p} t={t} lang={lang} /></More>
        <More title={t.skillsTitle}><Skills p={p} t={t} /></More>
      </section>
    </main>
  )
}

function Skills({ p, t }: { p: Project; t: T }) {
  const [name, setName] = useState('')
  const clean = name.trim().slice(0, 40), dup = p.skills.includes(clean)
  return (
    <>
      <p className="quiet">{t.skillsHint}</p>
      {p.skills.length > 0 && <ul className="lines">{p.skills.map(s => <li key={s} className="can"><span>{s}</span><button type="button" className="ghost square" aria-label={`${t.remove}: ${s}`} onClick={() => update(d => {
        d.skills = d.skills.filter(x => x !== s); d.shifts.forEach(x => delete x.skills[s]); d.employees.forEach(e => { e.skills = e.skills.filter(x => x !== s) })
      })}><Icon name="close" /></button></li>)}</ul>}
      <form className="add-line" onSubmit={e => { e.preventDefault(); if (clean && !dup) { update(d => { d.skills.push(clean) }); setName('') } }}>
        <input aria-label={t.skillName} placeholder={t.skillName} name="skill" autoComplete="off" value={name} maxLength={40} onChange={e => setName(e.target.value)} />
        <button type="submit" className="btn" disabled={!clean || dup}>{t.add}</button>
      </form>
    </>
  )
}

function Exceptions({ p, t, lang }: { p: Project; t: T; lang: Lang }) {
  const days = daysOf(p).filter(d => !p.exceptions.some(x => x.date === d))
  return (
    <>
      <p className="quiet">{t.exHint}</p>
      {p.exceptions.length > 0 && <ul className="exceptions">{p.exceptions.map(x => (
        <li key={x.date}>
          <div className="can"><b>{fmtDate(lang, x.date, true)}</b><button type="button" className="ghost square" aria-label={`${t.remove}: ${fmtDate(lang, x.date)}`} onClick={() => update(d => { d.exceptions = d.exceptions.filter(q => q.date !== x.date) })}><Icon name="close" /></button></div>
          <div className="pair">{p.shifts.map(s => <NumberField key={s.id} integer max={s.max} label={s.name[lang]} value={Math.min(s.max, x.need[s.id] ?? 0)} onChange={n => update(d => { d.exceptions.find(q => q.date === x.date)!.need[s.id] = n }, `ex${x.date}${s.id}`)} />)}</div>
        </li>
      ))}</ul>}
      <label className="field"><span className="label">{t.addEx}</span>
        <select value="" onChange={e => { const date = e.target.value; if (date) update(d => {
          const wd = (toDay(date) - toDay(d.start)) % 7
          d.exceptions.push({ date, need: Object.fromEntries(d.shifts.map(s => [s.id, s.need[wd]])) }); d.exceptions.sort((a, b) => a.date.localeCompare(b.date))
        }) }}><option value="">{t.choose}</option>{days.map(d => <option key={d} value={d}>{fmtDate(lang, d, true)}</option>)}</select></label>
    </>
  )
}
