/** Pieces shared by the first-time setup and the everyday pages, so both look and work the same. */
import { useState, type ReactNode } from 'react'
import type { AbsenceType, Employee, Lang, Pref, Project, Shift } from '../engine/types'
import { ABSENCES, capacity, draftProject, newEmployee, normalize, uid } from '../engine/model'
import { addDays, isoWeek, mondayOf, todayISO } from '../engine/dates'
import { clock, fmtDate, fmtNum, fmtRange, type T } from '../i18n'
import { update } from '../store'
import { Dialog, Icon, More, NumberField, Segmented } from '../ui/ui'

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
      {p.open && <fieldset className="checks days"><legend>{t.openDays}</legend>{t.weekdays.map((wd, d) => (
        <label key={d} className="chip"><input type="checkbox" checked={s.need[d] > 0} disabled={s.need[d] > 0 && open.length === 1} onChange={() => editShift(s.id, x => { x.need[d] = x.need[d] ? 0 : Math.max(1, least) })} /><span><span aria-hidden="true">{wd}</span><span className="visually-hidden">{t.weekdaysLong[d]}</span></span></label>
      ))}</fieldset>}
      <div className="pair">
        <TimeSelect label={t.timeFrom} value={s.start} onChange={m => times(m, end % 1440)} />
        <TimeSelect label={t.timeTo} note={end > 1440 ? t.nextDayMark : undefined} value={end} onChange={m => times(s.start, m)} />
        {p.open ? <NumberField label={varies ? `${t.places} (${Math.min(...open)}–${least})` : t.places} integer min={1} max={99} value={least} onChange={n => editShift(s.id, x => {
          x.need = x.need.some(v => v > 0) ? x.need.map(v => (v ? n : 0)) : x.need.map(() => n); x.max = n
        }, 'most')} /> : <>
        <NumberField label={varies ? `${t.leastLong} (${Math.min(...open)}–${least})` : t.leastLong} integer min={1} max={99} value={least} onChange={n => editShift(s.id, x => {
          // moves every open day by the same rule; closed days stay closed
          x.need = x.need.some(v => v > 0) ? x.need.map(v => (v ? n : 0)) : x.need.map(() => n)
          x.max = Math.max(x.max, n)
        }, 'least')} />
        <NumberField label={t.mostLong} integer min={1} max={99} value={s.max} onChange={n => editShift(s.id, x => { x.max = n; x.need = x.need.map(v => Math.min(v, n)) }, 'most')} /></>}
      </div>
      {p.open && <p className="quiet small">{t.placesHint}</p>}
    </>
  )
}

export function AddShift({ p, t }: { p: Project; t: T }) {
  return p.shifts.length >= 6 ? <p className="quiet">{t.maxSix}</p> : (
    <button type="button" className="btn wide" onClick={() => update(d => {
      const used = new Set(d.shifts.map(s => s.color)), color = [0, 1, 2, 3, 4, 5].find(c => !used.has(c)) ?? 0
      const free = (l: Lang) => [...(l === 'en' ? 'DEPLXZ' : d.open ? 'IPKLXZ' : 'VPKLXZ')].find(q => !d.shifts.some(s => s.letter[l] === q)) ?? '?'
      const like = d.shifts[0]?.need.map(n => (n ? (d.open ? n : 1) : 0)) ?? Array(7).fill(1)
      const id = `s${uid()}`
      // someone who is off a whole weekday stays off it
      d.employees.forEach(e => e.prefs.forEach(day => { if (d.shifts.every(q => day[q.id] === -2)) day[id] = -2 }))
      d.shifts.push({ id, name: d.open ? { fi: 'Ilta', en: 'Evening' } : { fi: 'Välivuoro', en: 'Day shift' }, letter: { fi: free('fi'), en: free('en') }, start: d.open ? 1020 : 600, duration: d.open ? 180 : 480, unpaidBreak: 0, color, need: like, max: d.open ? Math.max(1, ...like) : 2, skills: {} })
    })}><Icon name="plus" />{t.addShift}</button>
  )
}

/** Plain-language answer to "are there enough people?", nothing when there is nobody yet to count. */
export function Enough({ p, t, lang }: P) {
  const c = capacity(p), slack = Math.max(8, c.need * 0.05)
  const some = p.employees.some(e => e.hours === null), avg = Math.max(8, p.employees.length ? c.have / p.employees.length : 38)
  const num = (n: number) => fmtNum(lang, n, 0)
  if (!c.need) return null
  return <p className={`tip ${c.have < c.need - slack ? '' : 'ok'}`} role="status">
    {c.have < c.need - slack ? t.short(num(c.need), Math.ceil((c.need - c.have) / avg)) : some ? t.enoughPeople : c.agreed > c.most + slack ? t.tooMuch(num(c.agreed - c.most)) : t.enough}
  </p>
}

/* ---- people ---- */
export function AddPeople({ p, t, onAdded }: { p: Project; t: T; onAdded?: (e: Employee) => void }) {
  const [text, setText] = useState('')
  const add = (raw: string) => {
    const names = raw.split(/\r?\n/).map(x => x.split('\t')[0].trim().slice(0, 80)).filter(Boolean).slice(0, 200)
    if (!names.length) return
    const fresh = names.map(n => newEmployee(n, p.self, p.share ? null : 38))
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

export type Edit = (fn: (x: Employee) => void, tag?: string) => void
export const editPerson = (id: string): Edit => (fn, tag = '') => update(d => { const x = d.employees.find(q => q.id === id); if (x) fn(x) }, tag && `${tag}:${id}`)

const NEXT: Record<string, Pref> = { '0': 1, '1': -1, '-1': -2, '-2': 0 }
const MARK: Record<string, string> = { '1': '+', '0': '', '-1': '−', '-2': '×' }

/** Turning a whole shift or weekday off and on, on top of the finer per-cell wishes. */
export function Suits({ e, p, t, lang, edit }: { e: Employee; p: Project; t: T; lang: Lang; edit: Edit }) {
  const ids = p.shifts.map(s => s.id), days = [0, 1, 2, 3, 4, 5, 6]
  const no = (d: number, s: string) => e.prefs[d][s] === -2
  const shiftOff = new Set(ids.filter(s => days.every(d => no(d, s)))), dayOff = new Set(days.filter(d => ids.every(s => no(d, s))))
  const flip = (cells: [number, string][], on: boolean, keep: (d: number, s: string) => boolean) => edit(x => cells.forEach(([d, s]) => {
    if (!on) x.prefs[d][s] = -2; else if (!keep(d, s) && x.prefs[d][s] === -2) delete x.prefs[d][s]
  }))
  const chip = (key: string | number, text: ReactNode, on: boolean, last: boolean, toggle: () => void) => (
    <label key={key} className="chip"><input type="checkbox" checked={on} disabled={on && last} onChange={toggle} /><span>{text}</span></label>
  )
  // a day when nothing is open is not worth asking about
  const shown = days.filter(d => p.shifts.some(s => s.need[d] > 0)), left = shown.filter(d => !dayOff.has(d)).length
  return (
    <>
      {ids.length > 1 && <fieldset className="checks"><legend>{t.canDo}</legend>{p.shifts.map(s => chip(s.id, s.name[lang], !shiftOff.has(s.id), ids.length - shiftOff.size === 1,
        () => flip(days.map(d => [d, s.id]), shiftOff.has(s.id), d => dayOff.has(d))))}</fieldset>}
      <fieldset className="checks days"><legend>{t.canDays}</legend>{shown.map(d => chip(d, <><span aria-hidden="true">{t.weekdays[d]}</span><span className="visually-hidden">{t.weekdaysLong[d]}</span></>, !dayOff.has(d), left === 1,
        () => flip(ids.map(s => [d, s]), dayOff.has(d), (_, s) => shiftOff.has(s))))}</fieldset>
    </>
  )
}

export function Wishes({ e, p, t, lang, edit }: { e: Employee; p: Project; t: T; lang: Lang; edit: Edit }) {
  const pref = (d: number, sid: string): Pref => e.prefs[d][sid] ?? 0
  const cycle = (cells: [number, string][]) => {
    const v = NEXT[String(pref(...cells[0]))]
    edit(x => cells.forEach(([d, s]) => { if (v) x.prefs[d][s] = v; else delete x.prefs[d][s] }))
  }
  const week = [0, 1, 2, 3, 4, 5, 6]
  return (
    <>
      <p className="quiet">{t.prefsHint}</p>
      <table className="prefs">
        <thead><tr><td />{week.map(d => <th key={d} scope="col"><button type="button" aria-label={t.weekdaysLong[d]} onClick={() => cycle(p.shifts.map(s => [d, s.id]))}>{t.weekdays[d]}</button></th>)}</tr></thead>
        <tbody>
          {p.shifts.map(s => (
            <tr key={s.id}>
              <th scope="row"><button type="button" onClick={() => cycle(week.map(d => [d, s.id]))}><span className={`lid tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span><span className="pref-name">{s.name[lang]}</span></button></th>
              {week.map(d => { const v = pref(d, s.id); return <td key={d}><button type="button" className={`pref p${v}`} aria-label={`${t.weekdaysLong[d]}, ${s.name[lang]}: ${t.pref[v]}`} onClick={() => cycle([[d, s.id]])}>{MARK[v]}</button></td> })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="legend">{[1, 0, -1, -2].map(v => <li key={v}><span className={`pref p${v}`} aria-hidden="true">{MARK[v]}</span>{t.pref[v]}</li>)}</ul>
    </>
  )
}

/** One line about a person's availability that opens the choices. */
export function SuitsLine({ e, p, t, lang }: P & { e: Employee }) {
  const [open, setOpen] = useState(false), days = [0, 1, 2, 3, 4, 5, 6]
  const no = (d: number, s: Shift) => e.prefs[d][s.id] === -2
  const offShifts = p.shifts.filter(s => days.every(d => no(d, s))), offDays = days.filter(d => p.shifts.some(s => s.need[d] > 0) && p.shifts.every(s => no(d, s)))
  const finer = days.some(d => p.shifts.some(s => { const v = e.prefs[d][s.id] ?? 0; return v === 1 || v === -1 || (v === -2 && !offShifts.includes(s) && !p.shifts.every(q => no(d, q))) }))
  const off = [...offShifts.map(s => s.name[lang]), ...offDays.map(d => t.weekdays[d])]
  const parts = [off.length ? t.notSuits(off.join(', ')) : '', finer ? t.hasWishes : ''].filter(Boolean)
  return (
    <>
      <button type="button" className="suits" aria-label={`${e.name}: ${t.suits} ${parts.join(', ') || t.allSuits}`} onClick={() => setOpen(true)}><span className="suits-now">{parts.join(', ') || t.allSuits}</span><span className="suits-edit">{t.change}</span></button>
      {open && <Dialog title={e.name} onClose={() => setOpen(false)}>
        <Suits e={e} p={p} t={t} lang={lang} edit={editPerson(e.id)} />
        <More title={t.wishesTitle}><Wishes e={e} p={p} t={t} lang={lang} edit={editPerson(e.id)} /></More>
        <div className="dialog-actions"><button type="button" className="btn primary" onClick={() => setOpen(false)}>{t.done}</button></div>
      </Dialog>}
    </>
  )
}

/** Shifts or appointments. Switching starts the hours over, so it is only asked in the setup. */
export function Kind({ p, t }: { p: Project; t: T }) {
  return (
    <div className="ask"><p><b>{t.kind}</b></p>
      <Segmented label={t.kind} value={p.open ? 1 : 0} options={[[0, t.kindShifts], [1, t.kindOpen]] as const} onChange={v => update(d => {
        const { shifts, open, self, share } = draftProject(d.name, !!v)
        Object.assign(d, { shifts, open, self, share }); d.employees.forEach(e => { e.self = self; e.hours = share ? null : e.hours ?? 38; e.prefs = e.prefs.map(() => ({})) })
      })} />
      <p className="quiet small">{p.open ? t.kindHint.open : t.kindHint.shifts}</p></div>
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

/** Weekly hours are optional: without them the work is split by availability and the limits of each shift. */
export function Hours({ p, t }: { p: Project; t: T }) {
  return (
    <div className="ask"><p><b>{t.hoursAsk}</b></p>
      <Segmented label={t.hoursAsk} value={p.share ? 1 : 0} options={[[1, t.hoursShare], [0, t.hoursSet]] as const} onChange={v => update(d => { d.share = !!v; d.employees.forEach(e => { e.hours = v ? null : e.hours ?? 38 }) })} />
      <p className="quiet small">{p.share ? t.shareHint : t.setHint}</p></div>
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
