/** Pieces shared by the first-time setup and the everyday pages, so both look and work the same. */
import { useState } from 'react'
import type { AbsenceType, Employee, Lang, Project, Shift } from '../engine/types'
import { ABSENCES, capacity, newEmployee, normalize, uid } from '../engine/model'
import { addDays, isoWeek, mondayOf, todayISO } from '../engine/dates'
import { clock, fmtDate, fmtNum, fmtRange, type T } from '../i18n'
import { update } from '../store'
import { Dialog, Icon, NumberField, Segmented } from '../ui/ui'

type P = { p: Project; t: T; lang: Lang }
export const editShift = (id: string, fn: (s: Shift) => void, tag = '') => update(d => { const s = d.shifts.find(x => x.id === id); if (s) fn(s) }, tag && `${tag}:${id}`)

/* ---- shifts ---- */
/** A list instead of the browser's own time field: same look and size on every device, always 24 h. */
function TimeSelect({ label, value, onChange, note }: { label: string; value: number; onChange: (m: number) => void; note?: string }) {
  const v = value % 1440
  const times = Array.from({ length: 96 }, (_, i) => i * 15)
  if (!times.includes(v)) times.push(v), times.sort((a, b) => a - b)
  return (
    <label className="field"><span className="label">{label}{note && <span className="quiet"> {note}</span>}</span>
      <select className="num" value={v} onChange={e => onChange(Number(e.target.value))}>{times.map(m => <option key={m} value={m}>{clock(m)}</option>)}</select>
    </label>
  )
}

export function ShiftFields({ s, p, t, lang }: P & { s: Shift }) {
  const open = s.need.filter(n => n > 0), least = open.length ? Math.max(...open) : 0, varies = open.some(n => n !== open[0])
  const end = s.start + s.duration
  const times = (from: number, to: number) => editShift(s.id, x => {
    x.start = from; x.duration = Math.max(60, (to - from + 1440) % 1440 || 1440); x.unpaidBreak = Math.min(x.unpaidBreak, x.duration - 30)
  }, 'time')
  return (
    <>
      <div className="shift-head">
        <span className={`lid big tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span>
        <input aria-label={t.name} name={`n-${s.id}`} autoComplete="off" maxLength={40} value={s.name[lang]} onChange={e => editShift(s.id, x => { x.name[lang] = e.target.value }, 'name')} />
        <button type="button" className="ghost square" disabled={p.shifts.length < 2} aria-label={`${t.removeShift}: ${s.name[lang]}`} onClick={() => update(d => { d.shifts = d.shifts.filter(x => x.id !== s.id); Object.assign(d, normalize(d)) })}><Icon name="trash" /></button>
      </div>
      <div className="pair">
        <TimeSelect label={t.timeFrom} value={s.start} onChange={m => times(m, end % 1440)} />
        <TimeSelect label={t.timeTo} note={end > 1440 ? t.nextDayMark : undefined} value={end} onChange={m => times(s.start, m)} />
        <NumberField label={varies ? `${t.leastLong} (${Math.min(...open)}–${least})` : t.leastLong} integer min={1} max={99} value={least} onChange={n => editShift(s.id, x => {
          // moves every open day by the same rule; closed days stay closed
          x.need = x.need.some(v => v > 0) ? x.need.map(v => (v ? n : 0)) : x.need.map(() => n)
          x.max = Math.max(x.max, n)
        }, 'least')} />
        <NumberField label={t.mostLong} integer min={1} max={99} value={s.max} onChange={n => editShift(s.id, x => { x.max = n; x.need = x.need.map(v => Math.min(v, n)) }, 'most')} />
      </div>
    </>
  )
}

export function AddShift({ p, t }: { p: Project; t: T }) {
  return p.shifts.length >= 6 ? <p className="quiet">{t.maxSix}</p> : (
    <button type="button" className="btn wide" onClick={() => update(d => {
      const used = new Set(d.shifts.map(s => s.color)), color = [0, 1, 2, 3, 4, 5].find(c => !used.has(c)) ?? 0
      const free = (l: Lang) => [...(l === 'fi' ? 'VPKLXZ' : 'DEPLXZ')].find(q => !d.shifts.some(s => s.letter[l] === q)) ?? '?'
      const like = d.shifts[0]?.need.map(n => (n ? 1 : 0)) ?? Array(7).fill(1)
      d.shifts.push({ id: `s${uid()}`, name: { fi: 'Välivuoro', en: 'Day shift' }, letter: { fi: free('fi'), en: free('en') }, start: 600, duration: 480, unpaidBreak: 0, color, need: like, max: 2, skills: {} })
    })}><Icon name="plus" />{t.addShift}</button>
  )
}

/** Plain-language answer to "are there enough people?", nothing when there is nobody yet to count. */
export function Enough({ p, t, lang }: P) {
  const c = capacity(p), slack = Math.max(8, c.need * 0.05)
  const per = p.employees.filter(e => e.hours > 0), avg = per.length ? per.reduce((n, e) => n + e.hours, 0) / per.length : 38
  const num = (n: number) => fmtNum(lang, n, 0)
  if (!c.need) return null
  return <p className={`tip ${c.have < c.need - slack ? '' : 'ok'}`} role="status">
    {c.have < c.need - slack ? t.short(num(c.need), Math.ceil((c.need - c.have) / avg)) : c.have > c.most + slack ? t.tooMuch(num(c.have - c.most)) : t.enough}
  </p>
}

/* ---- people ---- */
export function AddPeople({ p, t, onAdded }: { p: Project; t: T; onAdded?: (e: Employee) => void }) {
  const [text, setText] = useState('')
  const add = (raw: string) => {
    const names = raw.split(/\r?\n/).map(x => x.split('\t')[0].trim().slice(0, 80)).filter(Boolean).slice(0, 200)
    if (!names.length) return
    const fresh = names.map(n => newEmployee(n, p.self))
    update(d => { d.employees.push(...fresh) })
    setText(''); onAdded?.(fresh[0])
  }
  return (
    <form className="add-line" onSubmit={e => { e.preventDefault(); add(text) }}>
      <input aria-label={t.nameHint} placeholder={t.nameHint} name="new-person" autoComplete="off" autoCapitalize="words" enterKeyHint="done" maxLength={80} value={text} onChange={e => setText(e.target.value)}
        onPaste={e => { const raw = e.clipboardData.getData('text'); if (/\n/.test(raw.trim())) { e.preventDefault(); add(raw) } }} />
      <button type="submit" className="btn primary" disabled={!text.trim()}>{t.add}</button>
    </form>
  )
}

/** Employees or self-employed: decides whether working-time law applies. */
export function Crew({ p, t }: { p: Project; t: T }) {
  const mixed = p.employees.some(e => e.self !== p.self)
  return (
    <div className="ask"><p><b>{t.crew}</b></p>
      <Segmented label={t.crew} value={p.self ? 1 : 0} options={[[0, t.staff], [1, t.selfs]] as const} onChange={v => update(d => { d.self = !!v; d.employees.forEach(e => { e.self = !!v }) })} />
      <p className="quiet small">{mixed ? t.crewMixed : p.self ? t.crewHint.self : t.crewHint.staff}</p></div>
  )
}

/* ---- period ---- */
export function PeriodFields({ p, t, lang }: P) {
  const from = mondayOf(todayISO()), starts = Array.from({ length: 27 }, (_, i) => addDays(from, i * 7))
  if (!starts.includes(p.start)) { starts.push(p.start); starts.sort() }
  return (
    <div className="pair stack-narrow">
      <label className="field"><span className="label">{t.firstWeek}</span>
        <select className="num" value={p.start} onChange={e => update(d => { d.start = e.target.value })}>{starts.map(x => <option key={x} value={x}>{t.week} {isoWeek(x)}: {fmtRange(lang, x, addDays(x, 6))}</option>)}</select></label>
      <label className="field"><span className="label">{t.howLong}</span>
        <select value={p.weeks} onChange={e => update(d => { d.weeks = Number(e.target.value) })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{t.weeks(i + 1)}</option>)}</select></label>
    </div>
  )
}

/* ---- time off ---- */
export function TimeOffList({ p, t, lang, only }: P & { only?: Employee }) {
  const [adding, setAdding] = useState(false)
  const rows = (only ? [only] : p.employees).flatMap(e => e.absences.map(a => ({ e, a }))).sort((x, y) => x.a.from.localeCompare(y.a.from))
  return (
    <>
      {rows.length > 0 && <ul className="lines">{rows.map(({ e, a }) => (
        <li key={a.id} className="can"><span>{!only && <b>{e.name}<br /></b>}{t.abs[a.type]} <span className="num quiet">{a.from === a.to ? fmtDate(lang, a.from) : fmtRange(lang, a.from, a.to)}</span></span>
          <button type="button" className="ghost square" aria-label={`${t.remove}: ${e.name}, ${t.abs[a.type]}`} onClick={() => update(d => { const x = d.employees.find(q => q.id === e.id); if (x) x.absences = x.absences.filter(q => q.id !== a.id) })}><Icon name="close" /></button></li>
      ))}</ul>}
      <button type="button" className="btn wide" disabled={!p.employees.length} onClick={() => setAdding(true)}><Icon name="plus" />{t.addTimeOff}</button>
      {adding && <TimeOff p={p} t={t} only={only} onClose={() => setAdding(false)} />}
    </>
  )
}

function TimeOff({ p, t, only, onClose }: { p: Project; t: T; only?: Employee; onClose: () => void }) {
  const [who, setWho] = useState(only?.id ?? p.employees[0].id), [type, setType] = useState<AbsenceType>('annual')
  const [from, setFrom] = useState(p.start), [to, setTo] = useState(p.start)
  const bad = !from || !to || to < from
  return (
    <Dialog title={t.addTimeOff} onClose={onClose}>
      <form className="column" onSubmit={v => {
        v.preventDefault()
        if (bad) return
        update(d => { const x = d.employees.find(q => q.id === who); if (x) { x.absences.push({ id: uid(), type, from, to }); x.absences.sort((a, b) => a.from.localeCompare(b.from)) } })
        onClose()
      }}>
        {!only && <label className="field"><span className="label">{t.who}</span><select name="who" value={who} onChange={e => setWho(e.target.value)}>{p.employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>}
        <label className="field"><span className="label">{t.type}</span><select name="type" value={type} onChange={e => setType(e.target.value as AbsenceType)}>{ABSENCES.map(k => <option key={k} value={k}>{t.abs[k]}</option>)}</select></label>
        <label className="field"><span className="label">{t.firstDay}</span><input name="from" type="date" required value={from} onChange={e => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value) }} /></label>
        <label className="field"><span className="label">{t.lastDay}</span><input name="to" type="date" required min={from} value={to} aria-invalid={bad} onChange={e => setTo(e.target.value)} /></label>
        {bad && <p className="bad small" role="status">{t.dateOrder}</p>}
        <div className="dialog-actions"><button type="button" className="btn" onClick={onClose}>{t.cancel}</button><button type="submit" className="btn primary" disabled={bad}>{t.add}</button></div>
      </form>
    </Dialog>
  )
}
