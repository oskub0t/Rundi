import { useMemo, useState } from 'react'
import type { Lang, Project, Shift } from '../engine/types'
import { capacity, daysOf, normalize, uid } from '../engine/model'
import { holidayOn, mondayOf, toDay } from '../engine/dates'
import { isNight } from '../engine/rules'
import { clock, fmtDate, fmtNum, type T } from '../i18n'
import { update } from '../store'
import { Dial, Icon, NumberField, Segmented } from '../ui/ui'

export function Shifts({ p, t, lang }: { p: Project; t: T; lang: Lang }) {
  const cap = useMemo(() => capacity(p), [p])
  const edit = (id: string, fn: (s: Shift) => void, tag = '') => update(d => { const s = d.shifts.find(x => x.id === id); if (s) fn(s) }, tag && `${tag}:${id}`)
  const gap = cap.have - cap.need, near = Math.abs(gap) <= Math.max(8, cap.need * 0.05), top = Math.max(cap.have, cap.need, 1)
  const hrs = (n: number) => `${fmtNum(lang, Math.abs(n), 0)} ${t.h}`
  const holidays = daysOf(p).flatMap(iso => { const h = holidayOn(toDay(iso)); return h ? [`${h[lang]} ${fmtDate(lang, iso)}`] : [] })
  const addShift = () => update(d => {
    const used = new Set(d.shifts.map(s => s.color)), color = [0, 1, 2, 3, 4, 5].find(c => !used.has(c)) ?? 0
    const free = (l: Lang) => [...(l === 'fi' ? 'VPKLXZ' : 'DEPLXZ')].find(q => !d.shifts.some(s => s.letter[l] === q)) ?? '?'
    d.shifts.push({ id: `s${uid()}`, name: { fi: 'Välivuoro', en: 'Mid shift' }, letter: { fi: free('fi'), en: free('en') }, start: 600, duration: 480, unpaidBreak: 0, color, need: [1, 1, 1, 1, 1, 0, 0], skills: {} })
  })
  return (
    <main className="page shifts">
      <header className="page-head">
        <div><h1>{t.shiftsTitle}</h1></div>
      </header>

      <div className="shifts-top">
        <section className="period">
          <h2>{t.period}</h2>
          <div className="form-row">
            <div className="field"><label htmlFor="start">{t.starts}</label><input id="start" name="start" type="date" step={7} min="1970-01-05" value={p.start} onChange={e => { const v = e.target.value; if (/^20\d\d-/.test(v)) update(d => { d.start = mondayOf(v) }) }} /></div>
            <div className="field"><label htmlFor="weeks">{t.length}</label><select id="weeks" name="weeks" value={p.weeks} onChange={e => update(d => { d.weeks = Number(e.target.value) })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{t.weeks(i + 1)}</option>)}</select></div>
          </div>
          <h2>{t.capTitle}</h2>
          <dl className="capacity">
            <div><dt>{t.capNeed}</dt><dd className="num">{hrs(cap.need)}</dd><div className="track" aria-hidden="true"><i className="fill-ink" style={{ width: `${(100 * cap.need) / top}%` }} /></div></div>
            <div><dt>{t.capHave}</dt><dd className="num">{hrs(cap.have)}</dd><div className="track" aria-hidden="true"><i className="fill-accent" style={{ width: `${(100 * cap.have) / top}%` }} /></div></div>
          </dl>
          <p className={gap < 0 && !near ? 'bad' : ''}>{near ? t.capOk : gap < 0 ? t.capShort(hrs(gap)) : t.capOver(hrs(gap))}</p>
        </section>
        <figure className="clock">
          <Dial shifts={p.shifts} size={260} labels={s => `${s.name[lang]} ${clock(s.start)}–${clock(s.start + s.duration)}`} />
          <figcaption><ul className="legend">{p.shifts.map(s => <li key={s.id}><span className={`lid tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span>{s.name[lang]} <span className="num quiet">{clock(s.start)}–{clock(s.start + s.duration)}</span></li>)}</ul></figcaption>
        </figure>
      </div>

      <section>
        <div className="row spread"><h2>{t.shiftTypes}</h2><button type="button" className="btn" onClick={addShift} disabled={p.shifts.length >= 6} data-tip={p.shifts.length >= 6 ? t.maxSix : undefined}><Icon name="plus" />{t.addShift}</button></div>
        <ul className="shift-list">
          {p.shifts.map(s => {
            const clash = p.shifts.some(x => x.id !== s.id && x.letter[lang].toUpperCase() === s.letter[lang].toUpperCase())
            const end = s.start + s.duration
            return (
              <li key={s.id}>
                <div className="form-row">
                  <span className={`lid big tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span>
                  <div className="field grow"><label htmlFor={`n-${s.id}`}>{t.name}</label><input id={`n-${s.id}`} name={`n-${s.id}`} autoComplete="off" maxLength={40} value={s.name[lang]} onChange={e => edit(s.id, x => { x.name[lang] = e.target.value }, 'name')} /></div>
                  <div className="field letter"><label htmlFor={`l-${s.id}`}>{t.letter}</label><input id={`l-${s.id}`} name={`l-${s.id}`} autoComplete="off" maxLength={2} value={s.letter[lang]} aria-invalid={clash || !s.letter[lang]} onChange={e => edit(s.id, x => { x.letter[lang] = e.target.value.toUpperCase().trim() }, 'letter')} /></div>
                  <div className="field"><label htmlFor={`s-${s.id}`}>{t.startTime}</label><input id={`s-${s.id}`} name={`s-${s.id}`} type="time" value={clock(s.start)} onChange={e => { const [h, m] = e.target.value.split(':').map(Number); if (Number.isFinite(h) && Number.isFinite(m)) edit(s.id, x => { x.start = h * 60 + m }, 'start') }} /></div>
                  <NumberField label={t.duration} unit={t.h} min={1} max={24} step={0.5} value={Math.round((s.duration / 60) * 100) / 100} onChange={n => edit(s.id, x => { x.duration = Math.round(n * 60); x.unpaidBreak = Math.min(x.unpaidBreak, x.duration - 30) }, 'dur')} />
                  <NumberField label={t.brk} unit={t.min} integer max={180} step={15} value={s.unpaidBreak} onChange={n => edit(s.id, x => { x.unpaidBreak = n }, 'brk')} />
                </div>
                <p className="quiet small num">{t.duration} {fmtNum(lang, s.duration / 60, 2)} {t.h}, {t.ends} {clock(end)}{end > 1440 ? ` ${t.nextDay}` : ''}{isNight(s) ? `. ${t.nightShift}` : ''}</p>
                {clash && <p className="bad small" role="status">{lang === 'fi' ? 'Toisella vuorolla on sama kirjain. Valitse eri kirjain, jotta lista ja Excel pysyvät selkeinä.' : 'Another shift uses the same letter. Pick a different one so the roster and Excel stay clear.'}</p>}
                <fieldset className="need"><legend>{t.needPerDay}</legend>
                  {t.weekdays.map((wd, d) => <div key={d} className="need-day"><span aria-hidden="true">{wd}</span><NumberField hideLabel integer label={`${s.name[lang]}, ${t.weekdaysLong[d]}`} max={99} value={s.need[d]} onChange={n => edit(s.id, x => { x.need[d] = n }, `need${d}`)} /></div>)}
                </fieldset>
                <div className="row spread">
                  <div className="row">{p.skills.map(k => <NumberField key={k} label={`${t.needSkill}: ${k}`} integer max={99} value={s.skills[k] ?? 0} onChange={n => edit(s.id, x => { if (n) x.skills[k] = n; else delete x.skills[k] }, `sk${k}`)} />)}</div>
                  {p.shifts.length > 1 && <button type="button" className="btn danger" onClick={() => update(d => { d.shifts = d.shifts.filter(x => x.id !== s.id); Object.assign(d, normalize(d)) })}><Icon name="trash" />{t.removeShift}</button>}
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="trio">
        <Skills p={p} t={t} />
        <section>
          <h2>{t.holTitle}</h2>
          <Segmented label={t.holTitle} value={p.rules.holidays} onChange={v => update(d => { d.rules.holidays = v })} options={(['sunday', 'normal', 'closed'] as const).map(k => [k, t.hol[k]] as const)} />
          {holidays.length > 0 && <p className="quiet">{t.holThis}: {holidays.join(', ')}</p>}
        </section>
        <Exceptions p={p} t={t} lang={lang} />
      </div>
    </main>
  )
}

function Skills({ p, t }: { p: Project; t: T }) {
  const [name, setName] = useState('')
  const clean = name.trim().slice(0, 40), dup = p.skills.includes(clean)
  return (
    <section>
      <h2>{t.skillsTitle}</h2>
      <p className="quiet">{t.skillsHint}</p>
      <ul className="lines">{p.skills.map(s => <li key={s} className="can"><span>{s}</span><button type="button" className="ghost square" aria-label={`${t.remove}: ${s}`} onClick={() => update(d => {
        d.skills = d.skills.filter(x => x !== s); d.shifts.forEach(x => delete x.skills[s]); d.employees.forEach(e => { e.skills = e.skills.filter(x => x !== s) })
      })}><Icon name="close" /></button></li>)}</ul>
      <form className="form-row" onSubmit={e => { e.preventDefault(); if (clean && !dup) { update(d => { d.skills.push(clean) }); setName('') } }}>
        <div className="field grow"><label htmlFor="skill">{t.skillName}</label><input id="skill" name="skill" autoComplete="off" value={name} maxLength={40} onChange={e => setName(e.target.value)} /></div>
        <button type="submit" className="btn" disabled={!clean || dup}>{t.add}</button>
      </form>
    </section>
  )
}

function Exceptions({ p, t, lang }: { p: Project; t: T; lang: Lang }) {
  const [date, setDate] = useState('')
  return (
    <section>
      <h2>{t.exTitle}</h2>
      <p className="quiet">{t.exHint}</p>
      <ul className="exceptions">{p.exceptions.map(x => (
        <li key={x.date}>
          <span className="num">{fmtDate(lang, x.date, true)}</span>
          <div className="row">{p.shifts.map(s => <NumberField key={s.id} integer max={99} label={s.name[lang]} value={x.need[s.id] ?? 0} onChange={n => update(d => { d.exceptions.find(q => q.date === x.date)!.need[s.id] = n }, `ex${x.date}${s.id}`)} />)}
            <button type="button" className="ghost square" aria-label={`${t.remove}: ${fmtDate(lang, x.date)}`} onClick={() => update(d => { d.exceptions = d.exceptions.filter(q => q.date !== x.date) })}><Icon name="close" /></button></div>
        </li>
      ))}</ul>
      <form className="form-row" onSubmit={e => {
        e.preventDefault()
        if (date && !p.exceptions.some(x => x.date === date)) update(d => {
          const wd = (toDay(date) - toDay(d.start)) % 7
          d.exceptions.push({ date, need: Object.fromEntries(d.shifts.map(s => [s.id, s.need[(wd + 7) % 7]])) }); d.exceptions.sort((a, b) => a.date.localeCompare(b.date))
        })
        setDate('')
      }}>
        <div className="field"><label htmlFor="ex">{t.date}</label><input id="ex" name="ex" type="date" required min={p.start} value={date} onChange={e => setDate(e.target.value)} /></div>
        <button type="submit" className="btn">{t.addEx}</button>
      </form>
    </section>
  )
}
