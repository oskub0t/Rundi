import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { Lang, Project } from '../engine/types'
import { candidates, type Analytics } from '../engine/analytics'
import { crowded, eachHit, HISTORY, sliceOf, timesOf, whyNot } from '../engine/rules'
import { daysOf } from '../engine/model'
import { holidayOn, isoWeek, toDay, todayISO, weekday } from '../engine/dates'
import { clock, fmtDate, fmtNum, fmtRange, fmtSigned, hours, reasonText, type T } from '../i18n'
import { HoursMark } from './parts'
import { redo, undo, update } from '../store'
import { Dialog, Icon, Segmented } from '../ui/ui'
import { Planning, usualTime } from './Planning'

const setCells = (cells: [string, string][], sid: string, lock = true) => update(p => {
  const locks = new Set(p.locks)
  for (const [id, iso] of cells) {
    const row = (p.assignments[id] ??= {})
    if (sid) row[iso] = sid; else delete row[iso]
    if (lock) locks.add(`${id}|${iso}`)
  }
  p.locks = [...locks]
})
const toggleLock = (id: string, iso: string) => update(p => {
  const k = `${id}|${iso}`
  p.locks = p.locks.includes(k) ? p.locks.filter(x => x !== k) : [...p.locks, k]
})

interface Props { p: Project; a: Analytics; t: T; lang: Lang; onExport: () => void; canUndo: boolean; canRedo: boolean; autoPlan: boolean; onPlanned: () => void }

export function Roster({ p, a, t, lang, onExport, canUndo, canRedo, autoPlan, onPlanned }: Props) {
  const days = useMemo(() => daysOf(p), [p.start, p.weeks])
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 48rem)').matches)
  const [mode, setMode] = useState<'all' | 'week'>('all')
  const [week, setWeek] = useState(() => { const w = Math.floor((toDay(todayISO()) - toDay(p.start)) / 7); return w >= 0 && w < p.weeks ? w : 0 })
  const [cell, setCell] = useState<{ id: string; iso: string; rect: DOMRect } | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const [planning, setPlanning] = useState(autoPlan ? usualTime(p) : 0)
  const [active, setActive] = useState<[number, number]>([0, 0])
  const table = useRef<HTMLTableElement>(null)
  useEffect(() => {
    const m = matchMedia('(max-width: 48rem)'), f = () => setNarrow(m.matches)
    m.addEventListener('change', f); return () => m.removeEventListener('change', f)
  }, [])

  const weekly = narrow || mode === 'week', w = Math.min(week, p.weeks - 1)
  const shown = weekly ? days.slice(w * 7, w * 7 + 7) : days
  const first = weekly ? w * 7 : 0
  const planned = Object.values(p.assignments).some(m => Object.keys(m).length > 0)
  const open = a.needed - a.filled
  const issueAt = useMemo(() => {
    const m = new Map<string, string>()
    for (const i of a.issues) m.set(`${i.employeeId}|${i.date}`, [m.get(`${i.employeeId}|${i.date}`), t.issue[i.kind]].filter(Boolean).join(', '))
    return m
  }, [a, t])
  const locks = useMemo(() => new Set(p.locks), [p.locks])

  const focusCell = (r: number, c: number) => {
    const R = Math.max(0, Math.min(p.employees.length - 1, r)), C = Math.max(0, Math.min(shown.length - 1, c))
    setActive([R, C])
    requestAnimationFrame(() => table.current?.querySelector<HTMLElement>(`[data-r="${R}"][data-c="${C}"]`)?.focus())
  }
  const at = (el: EventTarget) => {
    const b = (el as Element).closest<HTMLElement>('[data-r]')
    return b ? { b, r: Number(b.dataset.r), c: Number(b.dataset.c) } : null
  }
  const onKey = (e: React.KeyboardEvent) => {
    const x = at(e.target)
    if (!x || e.ctrlKey || e.metaKey || e.altKey) return
    const move: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    if (move[e.key]) { e.preventDefault(); focusCell(x.r + move[e.key][0], x.c + move[e.key][1]); return }
    const id = p.employees[x.r].id, iso = shown[x.c]
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); setCells([[id, iso]], ''); return }
    const s = p.shifts.find(q => q.letter[lang].toLowerCase() === e.key.toLowerCase())
    if (s) { e.preventDefault(); setCells([[id, iso]], s.id) }
  }

  const problems = a.issues.length + a.over.length
  const title = !a.needed ? t.noNeed : !planned ? t.notPlanned : open ? t.openShifts(open) : t.allFilled
  return (
    <main className="page roster">
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="sub">
            {fmtRange(lang, days[0], days[days.length - 1])}
            {planned && <>. {t.filledOf(a.filled, a.needed)} <span className={problems ? 'bad' : ''}>{problems ? t.problemsN(problems) : t.noProblems}</span></>}
          </p>
        </div>
        <div className="actions">
          {planned && <>
            <button type="button" className="ghost square" onClick={undo} disabled={!canUndo} aria-label={t.undo} data-tip={t.undo}><Icon name="undo" /></button>
            <button type="button" className="ghost square" onClick={redo} disabled={!canRedo} aria-label={t.redo} data-tip={t.redo}><Icon name="redo" /></button>
            <button type="button" className="ghost square wide-only" onClick={() => print()} aria-label={t.print} data-tip={t.print}><Icon name="print" /></button>
          </>}
          <button type="button" data-tour="plan" className={`btn ${planned ? '' : 'primary'}`} onClick={() => setPlanning(usualTime(p))} disabled={!a.needed || !p.employees.length}>{planned ? t.regenerate : t.generate}</button>
          {planned && <button type="button" className="btn primary" onClick={onExport}><Icon name="sheet" />{t.export}</button>}
        </div>
      </header>

      <div className="board-bar">
        <ul className="legend" aria-label={t.legend}>
          {p.shifts.map(s => <li key={s.id}><span className={`lid tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span>{s.name[lang]} <span className="num quiet">{clock(s.start)}–{clock(s.start + s.duration)}</span></li>)}
        </ul>
        <div className="view">
          {!narrow && <Segmented label={t.wholePeriod} value={mode} onChange={setMode} options={[['all', t.wholePeriod], ['week', t.oneWeek]] as const} />}
          {weekly && (
            <div className="pager">
              <button type="button" className="ghost square" aria-label={t.prevWeek} disabled={w === 0} onClick={() => setWeek(w - 1)}><Icon name="left" /></button>
              <span className="num" aria-live="polite">{t.week} {isoWeek(shown[0])}</span>
              <button type="button" className="ghost square" aria-label={t.nextWeek} disabled={w === p.weeks - 1} onClick={() => setWeek(w + 1)}><Icon name="right" /></button>
            </div>
          )}
        </div>
      </div>

      <div className={`board ${weekly ? 'weekly' : ''}`} style={{ '--cols': shown.length } as React.CSSProperties}>
        <table ref={table} role="grid" aria-label={t.nav.roster} aria-describedby="keys" onKeyDown={onKey}
          onFocus={e => { const x = at(e.target); if (x && (x.r !== active[0] || x.c !== active[1])) setActive([x.r, x.c]) }}
          onClick={e => { const x = at(e.target); if (x) setCell({ id: p.employees[x.r].id, iso: shown[x.c], rect: x.b.getBoundingClientRect() }) }}>
          <colgroup><col className="col-name" />{shown.map(d => <col key={d} />)}</colgroup>
          <thead>
            {!weekly && <tr className="weeks"><th scope="col" className="corner" />{Array.from({ length: p.weeks }, (_, i) => <th key={i} colSpan={7} scope="colgroup" className="week-start">{t.week} {isoWeek(days[i * 7])}</th>)}</tr>}
            <tr>
              <th scope="col" className="corner">{t.person}</th>
              {shown.map(iso => {
                const d = toDay(iso), wd = weekday(d), hol = holidayOn(d)?.[lang]
                return (
                  <th key={iso} scope="col" className={cls(wd, hol)}>
                    <button type="button" className="day" onClick={() => setDay(iso)} data-tip={hol} aria-label={`${fmtDate(lang, iso, true)}${hol ? `, ${hol}` : ''}`}>
                      <span>{t.weekdays[wd]}</span><b className="num">{Number(iso.slice(8))}{weekly && lang === 'fi' ? '.' : ''}</b>
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {p.employees.map((e, r) => (
              <Row key={e.id} r={r} p={p} a={a} days={shown} first={first} t={t} lang={lang} locks={locks} issueAt={issueAt} activeCol={active[0] === r ? Math.min(active[1], shown.length - 1) : active[0] >= p.employees.length && r === 0 ? 0 : -1} />
            ))}
          </tbody>
          <tfoot>
            {p.shifts.map((s, i) => (
              <tr key={s.id}>
                <th scope="row"><span className={`lid tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span><span className="foot-name">{s.name[lang]}</span></th>
                {shown.map((iso, c) => {
                  const x = a.daily[first + c], have = x.have[i], need = x.need[i], max = x.max[i]
                  return <td key={iso} className={`num ${c % 7 === 0 ? 'week-start' : ''} ${planned && (have < need || have > max) ? 'short' : 'met'}`} data-tip={`${s.name[lang]} ${fmtDate(lang, iso)}: ${have} (${need}–${max})`}>{!planned ? need || '' : have < need ? `${have}/${need}` : have > max ? `${have}/${max}` : have || ''}</td>
                })}
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
      {planned && <p className="quiet small">{t.tapHint} <span id="keys" className="wide-only">{t.keys}</span></p>}
      {p.locks.length > 0 && <p className="quiet small">{t.handSet(p.locks.length)} <button type="button" className="link" onClick={() => update(d => { d.locks = [] })}>{t.clearLocks}</button></p>}

      {planned && (a.gaps.length > 0 || problems > 0) && (
        <div className="findings">
          {a.gaps.length > 0 && <Findings title={t.gapsTitle} t={t} rows={a.gaps.map(g => {
            const s = p.shifts.find(x => x.id === g.shiftId)!
            return { key: g.date + g.shiftId + (g.skill ?? '') + (g.from ?? ''), iso: g.date, main: s.name[lang] + (g.from === undefined ? '' : ` ${hours({ start: g.from, end: g.to! })}`), extra: g.skill ? t.missingSkill(g.missing, g.skill) : t.missing(g.missing) }
          })} lang={lang} onPick={setDay} after={open > 0 && <button type="button" className="btn" onClick={() => setPlanning(20_000)}>{t.longer}</button>} />}
          {a.over.length > 0 && <Findings title={t.overTitle} t={t} rows={a.over.map(g => ({ key: g.date + g.shiftId, iso: g.date, main: p.shifts.find(x => x.id === g.shiftId)!.name[lang], extra: t.tooMany(g.extra) }))} lang={lang} onPick={setDay} />}
          {a.issues.length > 0 && <Findings title={t.issuesTitle} t={t} rows={a.issues.map((i, k) => ({ key: String(k), iso: i.date, main: p.employees.find(e => e.id === i.employeeId)!.name, extra: t.issue[i.kind] }))} lang={lang} onPick={setDay} />}
        </div>
      )}

      {cell && <CellMenu {...cell} p={p} a={a} t={t} lang={lang} locked={locks.has(`${cell.id}|${cell.iso}`)} onClose={() => setCell(null)} />}
      {day && <DayPanel iso={day} p={p} a={a} t={t} lang={lang} onClose={() => setDay(null)} />}
      {planning > 0 && <Planning p={p} ms={planning} t={t} onClose={() => { setPlanning(0); onPlanned() }} />}
    </main>
  )
}

const cls = (wd: number, hol?: string) => `${wd === 0 ? 'week-start' : ''} ${wd >= 5 || hol ? 'rest-day' : ''}`

const Row = memo(function Row({ r, p, a, days, first, t, lang, locks, issueAt, activeCol }: {
  r: number; p: Project; a: Analytics; days: string[]; first: number; t: T; lang: Lang; locks: Set<string>; issueAt: Map<string, string>; activeCol: number
}) {
  const e = p.employees[r], x = a.people[r], row = p.assignments[e.id] ?? {}, diff = x.diff
  return (
    <tr>
      <th scope="row" className="who" data-tip={`${e.name}: ${fmtNum(lang, x.hours)} ${t.h}${x.onCall || x.shared ? '' : ` (${fmtSigned(lang, diff)})`}`}>
        <span className="who-name">{e.name}</span>
        <span className="who-hours num">{fmtNum(lang, x.hours, 0)} {t.h}{!x.onCall && !x.shared && x.total > 0 && <span className="diff">{fmtSigned(lang, diff, 0)}</span>}</span>
      </th>
      {days.map((iso, c) => {
        const d = toDay(iso), wd = weekday(d), hol = holidayOn(d)?.[lang], s = p.shifts.find(q => q.id === row[iso])
        const away = a.ctx.absent[r][first + c], key = `${e.id}|${iso}`, bad = issueAt.get(key), lock = locks.has(key)
        const abs = away ? e.absences.find(q => q.from <= iso && q.to >= iso && (q.type === 'wish') === (away === 2)) : undefined
        const own = s ? a.ctx.own[r]?.[wd] : null, h = own && p.shifts[own.s] === s ? own : null
        const word = s ? (h ? `${s.name[lang]} ${hours(h)}` : s.name[lang]) : abs ? t.abs[abs.type] : t.off
        return (
          <td key={iso} role="gridcell" className={cls(wd, hol)}>
            <button type="button" data-r={r} data-c={c} tabIndex={c === activeCol ? 0 : -1}
              className={`cell ${s ? `lid tint-${s.color}` : ''} ${away === 1 ? 'away' : away === 2 ? 'wish' : ''} ${bad ? 'broken' : ''} ${lock ? 'locked' : ''}`}
              aria-label={`${e.name}, ${fmtDate(lang, iso)}: ${word}${lock ? `, ${t.locked}` : ''}${bad ? `, ${bad}` : ''}`}
              data-tip={bad ?? (abs ? t.abs[abs.type] : undefined) ?? (h ? word : undefined)}>{h ? <HoursMark h={h} /> : s?.letter[lang]}</button>
          </td>
        )
      })}
    </tr>
  )
})

function Findings({ title, rows, t, lang, onPick, after }: { title: string; after?: React.ReactNode; rows: { key: string; iso: string; main: string; extra: string }[]; t: T; lang: Lang; onPick: (iso: string) => void }) {
  const [all, setAll] = useState(false)
  return (
    <section>
      <h2>{title}</h2>
      <ul className="lines">
        {(all ? rows : rows.slice(0, 6)).map(r => (
          <li key={r.key}><button type="button" onClick={() => onPick(r.iso)}><span className="num when">{t.weekdays[weekday(toDay(r.iso))]} {fmtDate(lang, r.iso)}</span><span>{r.main}</span><span className="quiet">{r.extra}</span></button></li>
        ))}
      </ul>
      {rows.length > 6 && <button type="button" className="ghost" onClick={() => setAll(!all)}>{all ? t.showFewer : `${t.showAll} (${rows.length})`}</button>}
      {after}
    </section>
  )
}

function CellMenu({ id, iso, rect, p, a, t, lang, locked, onClose }: { id: string; iso: string; rect: DOMRect; p: Project; a: Analytics; t: T; lang: Lang; locked: boolean; onClose: () => void }) {
  const e = p.employees.findIndex(x => x.id === id), d = toDay(iso) - a.ctx.day0, now = p.assignments[id]?.[iso] ?? ''
  const pick = (sid: string) => { if (sid !== now) setCells([[id, iso]], sid); onClose() }
  return (
    <Dialog title={p.employees[e].name} onClose={onClose} anchor={rect} className="cell-menu">
      <p className="quiet">{fmtDate(lang, iso, true)}</p>
      <div className="choices">
        {p.shifts.map((s, i) => {
          const why = now === s.id ? null : whyNot(a.ctx, e, a.rows[e], d, i, true), full = now !== s.id && crowded(a.ctx, a.cover, e, a.rows[e], d, i), pref = a.ctx.pref[e][d * a.ctx.S + i]
          return (
            <button key={s.id} type="button" className="choice" aria-pressed={now === s.id} onClick={() => pick(s.id)}>
              <span className={`lid tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span>
              <span>{s.name[lang]} <span className="num quiet">{hours(timesOf(a.ctx, e, d, i))}</span>
                {why || full ? <span className="note bad"><Icon name="alert" />{why ? reasonText(t, why) : t.full}</span> : pref === 1 || pref === -1 ? <span className="note">{t.pref[pref]}</span> : null}
              </span>
              {now === s.id && <Icon name="check" />}
            </button>
          )
        })}
        <button type="button" className="choice" aria-pressed={!now} onClick={() => pick('')}><span className="lid empty" aria-hidden="true" /><span>{t.off}</span>{!now && <Icon name="check" />}</button>
      </div>
      <button type="button" className="btn" onClick={() => { toggleLock(id, iso); onClose() }}><Icon name="lock" />{locked ? t.unlock : t.lock}</button>
    </Dialog>
  )
}

function DayPanel({ iso, p, a, t, lang, onClose }: { iso: string; p: Project; a: Analytics; t: T; lang: Lang; onClose: () => void }) {
  const d = toDay(iso) - a.ctx.day0, hol = holidayOn(toDay(iso))?.[lang], day = a.daily[d]
  const title = fmtDate(lang, iso, true)
  return (
    <Dialog title={title[0].toUpperCase() + title.slice(1)} onClose={onClose} className="day-panel">
      {hol && <p>{hol}</p>}
      {p.shifts.map((s, i) => {
        const at = d * a.ctx.S + i, on = p.employees.flatMap((x, e) => {
          const now = a.rows[e][d + HISTORY], own = now >= 0 ? timesOf(a.ctx, e, d, now) : null
          if (!own || (own === a.ctx.std[now] && now !== i)) return []
          let here = false
          eachHit(a.ctx, e, d, now, cell => { if (cell === at) here = true })
          return here ? [own === a.ctx.std[now] ? x.name : `${x.name} ${hours(own)}`] : []
        }), short = day.have[i] < day.need[i]
        const parts = a.gaps.filter(g => g.date === iso && g.shiftId === s.id && !g.skill && g.from !== undefined), full = short && a.ctx.slices[i].some((_, q) => a.cover[sliceOf(a.ctx, at) + q] >= day.max[i])
        const skill = a.gaps.find(g => g.date === iso && g.shiftId === s.id && g.skill)
        const c = short && !full ? candidates(a, iso, s.id) : null
        return (
          <section key={s.id} className="day-shift">
            <h3><span className={`lid tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span>{s.name[lang]} <span className="num quiet">{clock(s.start)}–{clock(s.start + s.duration)}</span><span className={`num count ${short || day.have[i] > day.max[i] ? 'bad' : ''}`}>{day.have[i]} <span className="quiet">({day.need[i] === day.max[i] ? day.need[i] : `${day.need[i]}–${day.max[i]}`})</span></span></h3>
            {on.length > 0 && <p>{on.join(', ')}</p>}
            {parts.length > 0 && <p className="note bad"><Icon name="alert" />{parts.map(g => `${hours({ start: g.from!, end: g.to! })} ${t.missing(g.missing)}`).join(', ')}</p>}
            {skill && <p className="note bad"><Icon name="alert" />{t.missingSkill(skill.missing, skill.skill!)}</p>}
            {c && (c.can.length ? (
              <>
                <p className="quiet">{t.canTake}</p>
                <ul className="lines">
                  {c.can.slice(0, 5).map(x => <li key={x.id} className="can"><span>{x.name}</span><span className="num quiet">{fmtSigned(lang, x.diff, 0)} {t.h}{x.pref ? `, ${t.pref[x.pref].toLowerCase()}` : ''}</span><button type="button" className="btn small" onClick={() => setCells([[x.id, iso]], s.id)}>{t.assign}</button></li>)}
                </ul>
              </>
            ) : <p>{t.nobody}</p>)}
            {c && c.stopped.length > 0 && <details><summary>{t.stoppedBy}</summary><ul className="plain">{c.stopped.map(([k, n]) => <li key={k}><span className="num">{n}</span> {reasonText(t, k)}</li>)}</ul></details>}
          </section>
        )
      })}
    </Dialog>
  )
}
