import { useState } from 'react'
import type { AbsenceType, Employee, Lang, Pref, Project, RotationMode } from '../engine/types'
import { ABSENCES, cycleHours, newEmployee, patternPresets, uid } from '../engine/model'
import { fmtNum, fmtRange, type T } from '../i18n'
import { update } from '../store'
import { Dialog, Icon, NumberField } from '../ui/ui'

const NEXT: Record<string, Pref> = { '0': 1, '1': -1, '-1': -2, '-2': 0 }
const MARK: Record<string, string> = { '1': '+', '0': '', '-1': '−', '-2': '×' }

export function Team({ p, t, lang }: { p: Project; t: T; lang: Lang }) {
  const wide = matchMedia('(min-width: 60rem)').matches
  const [sel, setSel] = useState<string | null>(wide ? (p.employees[0]?.id ?? null) : null)
  const [many, setMany] = useState(false)
  const e = p.employees.find(x => x.id === sel) ?? null
  const add = (names: string[]) => {
    const fresh = names.map(newEmployee)
    update(d => { d.employees.push(...fresh) })
    setSel(fresh[0].id)
  }
  return (
    <main className={`page team ${e ? 'has-selection' : ''}`}>
      <header className="page-head">
        <div><h1>{t.teamTitle}</h1>{p.employees.length > 0 && <p className="sub num">{t.impSummary(p.employees.length, p.weeks).split(',')[0]}, {t.hoursTotal(fmtNum(lang, p.employees.reduce((n, x) => n + x.hours, 0)))}</p>}</div>
        <div className="actions">
          <button type="button" className="btn" onClick={() => setMany(true)}>{t.addMany}</button>
          <button type="button" className="btn primary" onClick={() => add([`${t.person} ${p.employees.length + 1}`])}><Icon name="plus" />{t.addPerson}</button>
        </div>
      </header>
      {!p.employees.length ? <p className="empty">{t.noPeople}</p> : (
        <div className="split">
          <nav className="people" aria-label={t.teamTitle}>
            <ul>
              {p.employees.map(x => (
                <li key={x.id}>
                  <button type="button" aria-current={x.id === sel || undefined} onClick={() => setSel(x.id)}>
                    <span className="who-name">{x.name}</span><span className="num quiet">{fmtNum(lang, x.hours, 2)} {t.h}</span>
                    <span className="quiet small">{[x.rotation.mode !== 'free' && t.rot[x.rotation.mode], ...x.skills, x.absences.length > 0 && t.abs[x.absences[0].type]].filter(Boolean).join(', ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {e ? <Editor key={e.id} e={e} p={p} t={t} lang={lang} onBack={() => setSel(null)} onSelect={setSel} /> : <p className="empty wide-only">{t.pickPerson}</p>}
        </div>
      )}
      {many && <Many t={t} onClose={() => setMany(false)} onAdd={n => { add(n); setMany(false) }} />}
    </main>
  )
}

function Many({ t, onClose, onAdd }: { t: T; onClose: () => void; onAdd: (n: string[]) => void }) {
  const [text, setText] = useState('')
  const names = text.split(/\r?\n/).map(x => x.split('\t')[0].trim().slice(0, 80)).filter(Boolean).slice(0, 200)
  return (
    <Dialog title={t.addMany} onClose={onClose}>
      <div className="field"><label htmlFor="many">{t.addManyHint}</label><textarea id="many" name="many" rows={8} value={text} onChange={e => setText(e.target.value)} autoFocus /></div>
      <div className="dialog-actions"><button type="button" className="btn" onClick={onClose}>{t.cancel}</button><button type="button" className="btn primary" disabled={!names.length} onClick={() => onAdd(names)}>{t.add}{names.length ? ` ${names.length}` : ''}</button></div>
    </Dialog>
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
        <div className="form-row">
          <div className="field grow"><label htmlFor="name">{t.name}</label><input id="name" name="name" autoComplete="off" value={e.name} maxLength={80} onChange={v => edit(x => { x.name = v.target.value }, 'name')} /></div>
          <NumberField label={t.contract} unit={t.h} value={e.hours} max={60} step={0.5} onChange={n => edit(x => { x.hours = n }, 'hours')} describedBy="oncall" />
          <NumberField label={t.wage} unit="€" value={e.wage} max={1000} step={0.5} onChange={n => edit(x => { x.wage = n }, 'wage')} describedBy="wage-hint" />
        </div>
        <p className="quiet small" id="oncall">{t.onCall}</p>
        <p className="quiet small" id="wage-hint">{t.wage}: {t.wageHint.toLowerCase()}</p>
        <fieldset className="checks"><legend>{t.skills}</legend>
          {p.skills.length ? p.skills.map(s => (
            <label key={s} className="chip"><input type="checkbox" checked={e.skills.includes(s)} onChange={v => edit(x => { x.skills = v.target.checked ? [...x.skills, s] : x.skills.filter(q => q !== s) })} /><span>{s}</span></label>
          )) : <p className="quiet small">{t.noSkills}</p>}
        </fieldset>
      </section>

      <section>
        <h2>{t.prefsTitle}</h2>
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
      </section>

      <Rotation e={e} p={p} t={t} lang={lang} edit={edit} />
      <Absences e={e} t={t} lang={lang} p={p} edit={edit} />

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
    <section>
      <h2>{t.rotationTitle}</h2>
      <div className="field"><label htmlFor="rot" className="visually-hidden">{t.rotationTitle}</label>
        <select id="rot" name="rot" value={r.mode} onChange={v => edit(x => {
          x.rotation.mode = v.target.value as RotationMode
          if (x.rotation.mode === 'pattern' && !x.rotation.pattern.length) x.rotation.pattern = presets[0].pattern
        })}>{(Object.keys(t.rot) as RotationMode[]).map(k => <option key={k} value={k}>{t.rot[k]}</option>)}</select></div>
      <p className="quiet">{t.rotHint[r.mode]}</p>
      {r.mode === 'pattern' && (
        <>
          <div className="row">{presets.map(x => <button type="button" key={x.key} className="btn small num" aria-pressed={same(x.pattern)} onClick={() => edit(q => { q.rotation.pattern = x.pattern; q.rotation.offset = null })}>{t.presets[x.key]}</button>)}</div>
          <div className="form-row">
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
    </section>
  )
}

function Absences({ e, p, t, lang, edit }: { e: Employee; p: Project; t: T; lang: Lang; edit: Edit }) {
  const [type, setType] = useState<AbsenceType>('annual'), [from, setFrom] = useState(''), [to, setTo] = useState('')
  const bad = !!from && !!to && to < from
  const submit = (v: React.FormEvent) => {
    v.preventDefault()
    if (!from || bad) return
    edit(x => { x.absences.push({ id: uid(), type, from, to: to || from }); x.absences.sort((a, b) => a.from.localeCompare(b.from)) })
    setFrom(''); setTo('')
  }
  return (
    <section>
      <h2>{t.absTitle}</h2>
      <p className="quiet">{t.absHint}</p>
      {e.absences.length ? (
        <ul className="lines">{e.absences.map(a => (
          <li key={a.id} className="can"><span>{t.abs[a.type]}</span><span className="num quiet">{fmtRange(lang, a.from, a.to)}</span>
            <button type="button" className="ghost square" aria-label={`${t.remove}: ${t.abs[a.type]}`} onClick={() => edit(x => { x.absences = x.absences.filter(q => q.id !== a.id) })}><Icon name="close" /></button></li>
        ))}</ul>
      ) : <p className="quiet">{t.noAbs}</p>}
      <form className="form-row" onSubmit={submit}>
        <div className="field"><label htmlFor="ab-type">{t.type}</label><select id="ab-type" name="ab-type" value={type} onChange={v => setType(v.target.value as AbsenceType)}>{ABSENCES.map(k => <option key={k} value={k}>{t.abs[k]}</option>)}</select></div>
        <div className="field"><label htmlFor="ab-from">{t.from}</label><input id="ab-from" name="ab-from" type="date" required value={from} onFocus={() => { if (!from) setFrom(p.start) }} onChange={v => setFrom(v.target.value)} /></div>
        <div className="field"><label htmlFor="ab-to">{t.to}</label><input id="ab-to" name="ab-to" type="date" min={from || undefined} value={to} aria-invalid={bad} aria-describedby="ab-err" onChange={v => setTo(v.target.value)} /></div>
        <button type="submit" className="btn">{t.addAbs}</button>
      </form>
      <p id="ab-err" className="bad small" role="status">{bad ? t.dateOrder : ''}</p>
    </section>
  )
}
