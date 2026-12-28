import { useState } from 'react'
import type { Employee, Lang, Project, RotationMode } from '../engine/types'
import { cycleHours, patternPresets, uid } from '../engine/model'
import { fmtNum, fmtRange, type T } from '../i18n'
import { update } from '../store'
import { Icon, More, NumberField, Segmented } from '../ui/ui'
import { AddPeople, editPerson, Palette, TimeOffList, Week, type Brush, type Edit } from './parts'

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
                  <span className="who-name">{x.name}</span><span className="num quiet">{x.hours === null ? t.shared : `${fmtNum(lang, x.hours, 2)}${x.hoursMax ? `–${fmtNum(lang, x.hoursMax, 2)}` : ''} ${t.perWeek}`}</span>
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

function Editor({ e, p, t, lang, onBack, onSelect }: { e: Employee; p: Project; t: T; lang: Lang; onBack: () => void; onSelect: (id: string | null) => void }) {
  const edit = editPerson(e.id), [brush, setBrush] = useState<Brush>(-2)
  return (
    <div className="editor">
      <button type="button" className="ghost narrow-only" onClick={onBack}><Icon name="left" />{t.teamTitle}</button>
      <section>
        <label className="field"><span className="label">{t.name}</span><input name="name" autoComplete="off" value={e.name} maxLength={80} onChange={v => edit(x => { x.name = v.target.value }, 'name')} /></label>
        <Segmented label={t.crewIs} value={e.self ? 1 : 0} options={[[0, t.staffOne], [1, t.selfOne]] as const} onChange={v => edit(x => { x.self = !!v })} />
        <Segmented label={t.hoursTitle} value={e.hours === null ? 1 : 0} options={[[1, t.hoursShare], [0, t.hoursSet]] as const} onChange={v => edit(x => { x.hours = v ? null : 38 })} />
        {e.hours !== null && <><p className="label">{e.self ? t.wantHours : t.contract}</p><div className="pair"><NumberField label={t.least} unit={t.h} value={e.hours} max={60} step={0.5} onChange={n => edit(x => { x.hours = n; if ((x.hoursMax ?? 0) <= n) x.hoursMax = null }, 'hours')} describedBy="oncall" />
        <NumberField label={t.most} unit={t.h} value={e.hoursMax ?? e.hours} min={e.hours} max={60} step={0.5} onChange={n => edit(x => { x.hoursMax = n > (x.hours ?? 0) ? n : null }, 'hoursMax')} describedBy="range" /></div>
        <p className="quiet small" id="range">{t.rangeHint}</p>
        <p className="quiet small" id="oncall">{e.self ? t.onCallSelf : t.onCall}</p></>}
      </section>

      <section><h2>{t.timeOff}</h2><TimeOffList p={p} t={t} lang={lang} only={e} /></section>
      <section><h2>{t.prefsTitle}</h2><Palette brush={brush} onChange={setBrush} t={t} /><Week e={e} p={p} t={t} lang={lang} brush={brush} /></section>

      <div className="folds">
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

function Rotation({ e, p, t, lang, edit }: { e: Employee; p: Project; t: T; lang: Lang; edit: Edit }) {
  const r = e.rotation, presets = patternPresets(p.shifts), ids = ['', ...p.shifts.map(s => s.id)]
  const gives = cycleHours(p.shifts, r.pattern), diff = gives - (e.hours ?? gives), off = !!e.hours && Math.abs(diff) >= 1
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
