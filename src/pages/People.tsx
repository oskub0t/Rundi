import { useState, type ReactNode } from 'react'
import type { Employee, Lang, Pref, Project, RotationMode } from '../engine/types'
import { cycleHours, patternPresets, uid } from '../engine/model'
import { fmtNum, fmtRange, type T } from '../i18n'
import { update } from '../store'
import { Icon, More, NumberField, Segmented } from '../ui/ui'
import { AddPeople, TimeOffList } from './parts'

const NEXT: Record<string, Pref> = { '0': 1, '1': -1, '-1': -2, '-2': 0 }
const MARK: Record<string, string> = { '1': '+', '0': '', '-1': '−', '-2': '×' }

export function People({ p, t, lang }: { p: Project; t: T; lang: Lang }) {
  const wide = matchMedia('(min-width: 48.01rem)').matches
  const [sel, setSel] = useState<string | null>(wide ? (p.employees[0]?.id ?? null) : null)
  const e = p.employees.find(x => x.id === sel) ?? null
  return (
    <main className={`page team ${e ? 'has-selection' : ''}`}>
      <header className="page-head"><div><h1>{t.teamTitle}</h1></div></header>
      <div className="split">
        <div className="people-side">
          <AddPeople p={p} t={t} />
          {p.employees.length > 0 && <nav className="people" aria-label={t.teamTitle}><ul>
            {p.employees.map(x => (
              <li key={x.id}>
                <button type="button" aria-current={x.id === sel || undefined} onClick={() => { setSel(x.id); if (!wide) scrollTo(0, 0) }}>
                  <span className="who-name">{x.name}</span><span className="num quiet">{fmtNum(lang, x.hours, 2)} {t.perWeek}</span>
                  {x.absences.length > 0 && <span className="quiet small">{t.abs[x.absences[0].type]} <span className="num">{fmtRange(lang, x.absences[0].from, x.absences[0].to)}</span></span>}
                </button>
              </li>
            ))}
          </ul></nav>}
        </div>
        {e ? <Editor key={e.id} e={e} p={p} t={t} lang={lang} onBack={() => setSel(null)} onSelect={setSel} /> : <p className="empty wide-only">{p.employees.length ? t.pickPerson : t.noPeople}</p>}
      </div>
    </main>
  )
}

/** Turning a whole shift or weekday off and on, on top of the finer per-cell wishes. */
function Suits({ e, p, t, lang, edit }: { e: Employee; p: Project; t: T; lang: Lang; edit: Edit }) {
  const ids = p.shifts.map(s => s.id), days = [0, 1, 2, 3, 4, 5, 6]
  const no = (d: number, s: string) => e.prefs[d][s] === -2
  const shiftOff = new Set(ids.filter(s => days.every(d => no(d, s)))), dayOff = new Set(days.filter(d => ids.every(s => no(d, s))))
  const flip = (cells: [number, string][], on: boolean, keep: (d: number, s: string) => boolean) => edit(x => cells.forEach(([d, s]) => {
    if (!on) x.prefs[d][s] = -2; else if (!keep(d, s) && x.prefs[d][s] === -2) delete x.prefs[d][s]
  }))
  const chip = (key: string | number, text: ReactNode, on: boolean, last: boolean, toggle: () => void) => (
    <label key={key} className="chip"><input type="checkbox" checked={on} disabled={on && last} onChange={toggle} /><span>{text}</span></label>
  )
  return (
    <>
      <fieldset className="checks"><legend>{t.canDo}</legend>{p.shifts.map(s => chip(s.id, s.name[lang], !shiftOff.has(s.id), ids.length - shiftOff.size === 1,
        () => flip(days.map(d => [d, s.id]), shiftOff.has(s.id), d => dayOff.has(d))))}</fieldset>
      <fieldset className="checks days"><legend>{t.canDays}</legend>{days.map(d => chip(d, <><span aria-hidden="true">{t.weekdays[d]}</span><span className="visually-hidden">{t.weekdaysLong[d]}</span></>, !dayOff.has(d), 7 - dayOff.size === 1,
        () => flip(ids.map(s => [d, s]), dayOff.has(d), (_, s) => shiftOff.has(s))))}</fieldset>
    </>
  )
}

function Editor({ e, p, t, lang, onBack, onSelect }: { e: Employee; p: Project; t: T; lang: Lang; onBack: () => void; onSelect: (id: string | null) => void }) {
  const edit = (fn: (x: Employee) => void, tag = '') => update(d => { const x = d.employees.find(q => q.id === e.id); if (x) fn(x) }, tag && `${tag}:${e.id}`)
  const pref = (d: number, sid: string): Pref => e.prefs[d][sid] ?? 0
  const cycle = (cells: [number, string][]) => {
    const v = NEXT[String(pref(...cells[0]))]
    edit(x => cells.forEach(([d, s]) => { if (v) x.prefs[d][s] = v; else delete x.prefs[d][s] }))
  }
  const week = [0, 1, 2, 3, 4, 5, 6]
  return (
    <div className="editor">
      <button type="button" className="ghost narrow-only" onClick={onBack}><Icon name="left" />{t.teamTitle}</button>
      <section>
        <label className="field"><span className="label">{t.name}</span><input name="name" autoComplete="off" value={e.name} maxLength={80} onChange={v => edit(x => { x.name = v.target.value }, 'name')} /></label>
        <Segmented label={t.crewIs} value={e.self ? 1 : 0} options={[[0, t.staffOne], [1, t.selfOne]] as const} onChange={v => edit(x => { x.self = !!v })} />
        <NumberField label={e.self ? t.wantHours : t.contract} unit={t.h} value={e.hours} max={60} step={0.5} onChange={n => edit(x => { x.hours = n }, 'hours')} describedBy="oncall" />
        <p className="quiet small" id="oncall">{e.self ? t.onCallSelf : t.onCall}</p>
      </section>

      <section><h2>{t.timeOff}</h2><TimeOffList p={p} t={t} lang={lang} only={e} /></section>
      <section><Suits e={e} p={p} t={t} lang={lang} edit={edit} /></section>

      <div className="folds">
      <More title={t.wishesTitle}>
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
      </More>
      <More title={t.rotationTitle}><Rotation e={e} p={p} t={t} lang={lang} edit={edit} /></More>
      {p.skills.length > 0 && <More title={t.skills}><div className="checks">{p.skills.map(s => (
        <label key={s} className="chip"><input type="checkbox" checked={e.skills.includes(s)} onChange={v => edit(x => { x.skills = v.target.checked ? [...x.skills, s] : x.skills.filter(q => q !== s) })} /><span>{s}</span></label>
      ))}</div></More>}
      </div>

      <div className="row spread">
        <button type="button" className="btn" onClick={() => {
          const id = uid()
          update(d => { d.employees.push({ ...structuredClone(e), id, name: `${t.person} ${d.employees.length + 1}`, absences: [], rotation: { ...structuredClone(e.rotation), offset: null } }) })
          onSelect(id)
        }}><Icon name="copy" />{t.duplicate}</button>
        <button type="button" className="btn danger" onClick={() => {
          const i = p.employees.findIndex(x => x.id === e.id)
          update(d => {
            d.employees = d.employees.filter(x => x.id !== e.id)
            for (const m of [d.assignments, d.history, d.carry]) delete m[e.id]
            d.locks = d.locks.filter(k => !k.startsWith(`${e.id}|`))
          })
          const rest = p.employees.filter(x => x.id !== e.id)
          onSelect(rest[Math.min(i, rest.length - 1)]?.id ?? null)
        }}><Icon name="trash" />{t.removePerson}</button>
      </div>
    </div>
  )
}

type Edit = (fn: (x: Employee) => void, tag?: string) => void

function Rotation({ e, p, t, lang, edit }: { e: Employee; p: Project; t: T; lang: Lang; edit: Edit }) {
  const r = e.rotation, presets = patternPresets(p.shifts), ids = ['', ...p.shifts.map(s => s.id)]
  const gives = cycleHours(p.shifts, r.pattern), diff = gives - e.hours, off = e.hours > 0 && Math.abs(diff) >= 1
  const same = (x: string[]) => x.length === r.pattern.length && x.every((v, i) => v === r.pattern[i])
  return (
    <>
      <div className="field"><label htmlFor="rot" className="visually-hidden">{t.rotationTitle}</label>
        <select id="rot" name="rot" value={r.mode} onChange={v => edit(x => {
          x.rotation.mode = v.target.value as RotationMode
          if (x.rotation.mode === 'pattern' && !x.rotation.pattern.length) x.rotation.pattern = presets[0].pattern
        })}>{(Object.keys(t.rot) as RotationMode[]).map(k => <option key={k} value={k}>{t.rot[k]}</option>)}</select></div>
      <p className="quiet">{t.rotHint[r.mode]}</p>
      {r.mode === 'pattern' && (
        <>
          <div className="row">{presets.map(x => <button type="button" key={x.key} className="btn small num" aria-pressed={same(x.pattern)} onClick={() => edit(q => { q.rotation.pattern = x.pattern; q.rotation.offset = null })}>{t.presets[x.key]}</button>)}</div>
          <div className="pair">
            <NumberField label={t.pattern} unit={t.days} integer min={1} max={84} value={r.pattern.length} onChange={n => edit(x => { x.rotation.pattern = Array.from({ length: n }, (_, i) => x.rotation.pattern[i] ?? ''); x.rotation.offset = null }, 'len')} />
            <div className="field"><label htmlFor="off">{t.patStart}</label>
              <select id="off" name="off" value={r.offset ?? ''} onChange={v => edit(x => { x.rotation.offset = v.target.value === '' ? null : Number(v.target.value) })}>
                <option value="">{t.patAuto}</option>{r.pattern.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
              </select></div>
          </div>
          <p className="quiet small">{t.patternHint}</p>
          <div className="pattern">{r.pattern.map((sid, i) => {
            const s = p.shifts.find(x => x.id === sid)
            return <button type="button" key={i} className={`lid ${s ? `tint-${s.color}` : 'empty'}`} aria-label={`${i + 1}: ${s ? s.name[lang] : t.off}`} onClick={() => edit(x => { x.rotation.pattern[i] = ids[(ids.indexOf(sid) + 1) % ids.length] })}>{s?.letter[lang]}</button>
          })}</div>
          <p className="num" role="status">{t.patHours(fmtNum(lang, gives, 1))}{off && <span className="bad"> {(diff < 0 ? t.patUnder : t.patOver)(fmtNum(lang, Math.abs(diff), 1))}</span>}</p>
        </>
      )}
    </>
  )
}
