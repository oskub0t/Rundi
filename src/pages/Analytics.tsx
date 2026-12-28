import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import type { Lang, Project } from '../engine/types'
import { standby, type Analytics as A, type PersonStats } from '../engine/analytics'
import { addDays, isoWeek, toDay, weekday } from '../engine/dates'
import { More } from '../ui/ui'
import { fmtDate, fmtNum, fmtPct, fmtSigned, type T } from '../i18n'

type Sort = 'name' | 'strain' | 'hours' | 'nights' | 'weekends'

export function Analytics({ p, a, t, lang }: { p: Project; a: A; t: T; lang: Lang }) {
  const spare = useMemo(() => standby(a), [a])
  const [sort, setSort] = useState<Sort>('strain')
  if (!a.people.some(x => x.total)) return <main className="page analytics"><header className="page-head"><div><h1>{t.anTitle}</h1></div></header><p className="empty">{t.anEmpty}</p></main>

  const num = (n: number, d = 1) => fmtNum(lang, n, d)
  const people = a.people.filter(x => x.total || !x.onCall)
  const maxHours = Math.max(1, ...people.map(x => Math.max(x.hours, x.targetMax)))
  const maxShifts = Math.max(1, ...people.map(x => x.total))
  const maxDuty = Math.max(1, ...a.onDuty.flat())
  const flat = spare.flat().filter((x): x is number => x !== null), zero = flat.filter(x => x === 0).length
  const key: Record<Sort, (x: PersonStats, y: PersonStats) => number> = {
    name: (x, y) => x.name.localeCompare(y.name, lang), strain: (x, y) => y.strain - x.strain, hours: (x, y) => y.diff - x.diff,
    nights: (x, y) => y.nights - x.nights, weekends: (x, y) => y.weekends - x.weekends,
  }
  const sorted = [...people].sort(key[sort])
  const pct = (v: number | null) => (v === null ? '–' : fmtPct(lang, v)), agreed = people.filter(x => x.use !== null)
  const goal = (x: PersonStats) => (Math.round(x.targetMax) > Math.round(x.target) ? `${num(x.target, 0)}–${num(x.targetMax, 0)}` : num(x.target, 0))
  const kpis: [string, string, string?, boolean?][] = [
    [pct(a.utilization.total), t.util, undefined, p.open && a.utilization.empty > 0],
    p.open ? [num(a.utilization.empty, 0), t.empty, undefined, a.utilization.empty > 0] : [pct(a.needed ? a.filled / a.needed : 1), t.kpiFilled, `${a.filled}/${a.needed}`],
    [num(a.issues.length, 0), t.kpiIssues, undefined, a.issues.length > 0],
    [a.prefScore === null ? '–' : fmtPct(lang, a.prefScore), t.kpiPref],
    [num(a.fairness.score, 0), t.kpiFair, t.kpiFairHint],
    agreed.length ? [pct(a.staffUse.total), t.staffUtil] : [`${num(a.totalHours, 0)} ${t.h}`, t.kpiHours],
  ]
  const Head = ({ k, children }: { k: Sort; children: ReactNode }) => <th scope="col" aria-sort={sort === k ? (k === 'name' ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => setSort(k)}>{children}</button></th>

  return (
    <main className="page analytics">
      <header className="page-head"><div><h1>{t.anTitle}</h1></div></header>
      <dl className="kpis">{kpis.map(([v, l, tip, bad]) => <div key={l} data-tip={tip} tabIndex={tip ? 0 : undefined}><dt>{l}</dt><dd className={`num ${bad ? 'bad' : ''}`}>{v}</dd></div>)}</dl>

      <div className="charts">
        <section className="full">
          <h2>{t.util}</h2><p className="quiet">{t.utilHint}</p>
          <Utilization p={p} a={a} t={t} lang={lang} />
        </section>
        {agreed.length > 0 && <section className="full">
          <h2>{t.staffUtil}</h2><p className="quiet">{t.staffUtilHint}</p>
          <StaffUse people={agreed} p={p} a={a} t={t} lang={lang} />
        </section>}
        <section>
          <h2>{t.chHours}</h2><p className="quiet">{t.chHoursHint}</p>
          <ul className="bars">{people.map(x => (
            <li key={x.id} tabIndex={0} data-tip={`${x.name}: ${num(x.hours)} ${t.h}${x.onCall ? '' : ` / ${goal(x)} ${t.h} (${fmtSigned(lang, x.diff)})`}`}>
              <span className="bar-name">{x.name}</span>
              <span className="track" aria-hidden="true"><i className="fill-accent" style={{ width: `${(100 * x.hours) / maxHours}%` }} />{!x.onCall && <b className="tick" style={{ left: `${(100 * x.target) / maxHours}%` }} />}</span>
              <span className="num bar-value">{num(x.hours, 0)}{!x.onCall && <span className="quiet"> / {goal(x)}</span>}</span>
            </li>
          ))}</ul>
        </section>

        <section>
          <h2>{t.chMix}</h2>
          <ul className="legend">{p.shifts.map(s => <li key={s.id}><span className={`swatch fill-${s.color}`} aria-hidden="true" />{s.name[lang]}</li>)}</ul>
          <ul className="bars">{people.map(x => (
            <li key={x.id} tabIndex={0} data-tip={`${x.name}: ${p.shifts.map((s, i) => `${s.name[lang]} ${x.shifts[i]}`).join(', ')}`}>
              <span className="bar-name">{x.name}</span>
              <span className="track stack" aria-hidden="true">{p.shifts.map((s, i) => x.shifts[i] > 0 && <i key={s.id} className={`fill-${s.color}`} style={{ width: `${(100 * x.shifts[i]) / maxShifts}%` }} />)}</span>
              <span className="num bar-value">{x.total}</span>
            </li>
          ))}</ul>
        </section>

        {people.some(x => x.nights || x.weekends) && <section>
          <h2>{t.chFair}</h2><p className="quiet">{t.chFairHint}</p>
          <Diverging people={people.filter(x => !x.onCall)} t={t} lang={lang} />
        </section>}

      </div>
      <More title={t.moreStats}>
      <div className="charts">
        <section>
          <h2>{t.chHeat}</h2><p className="quiet">{t.chHeatHint}</p>
          <table className="heat">
            <thead><tr><td />{a.onDuty[0].map((_, h) => <th key={h} scope="col">{h % 6 === 0 ? h : <span className="visually-hidden">{h}</span>}</th>)}</tr></thead>
            <tbody>{a.onDuty.map((row, d) => (
              <tr key={d}><th scope="row">{t.weekdays[d]}</th>{row.map((v, h) => {
                const short = v < a.wanted[d][h] - 0.05
                return <td key={h} className={short ? 'unmet' : ''} style={{ '--v': `${Math.round((100 * v) / maxDuty)}%` } as CSSProperties} data-tip={`${t.weekdays[d]} ${h}–${h + 1}: ${num(v)} ${t.people}, ${t.needed} ${num(a.wanted[d][h])}`}><span className="visually-hidden">{num(v)}</span></td>
              })}</tr>
            ))}</tbody>
          </table>
          <p className="scale num" aria-hidden="true"><span>0</span><i /><span>{num(maxDuty)}</span></p>
        </section>

        <section className="full">
          <h2>{t.chStandby}</h2>
          <p>{t.standbyZero(zero, flat.length)} <span className="quiet">{t.chStandbyHint}</span></p>
          <div className="scroll" tabIndex={0} role="group" aria-label={t.chStandby}>
            <table className="standby">
              <thead><tr><td />{a.daily.map((x, d) => <th key={x.date} scope="col" className={d % 7 === 0 ? 'week-start' : ''}><span>{t.weekdays[weekday(toDay(x.date))]}</span> {Number(x.date.slice(8))}</th>)}</tr></thead>
              <tbody>{p.shifts.map((s, i) => (
                <tr key={s.id}><th scope="row">{s.name[lang]}</th>{spare.map((day, d) => <td key={d} className={`num ${d % 7 === 0 ? 'week-start' : ''} ${day[i] === 0 ? 'none' : day[i] === null ? 'na' : ''}`} style={{ '--v': `${Math.min(100, (day[i] ?? 0) * 16)}%` } as CSSProperties} data-tip={day[i] === null ? undefined : `${s.name[lang]} ${fmtDate(lang, a.daily[d].date)}: ${day[i]} ${t.standby}`}>{day[i]}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        </section>

        <section className="full">
          <h2>{t.chStrain}</h2><p className="quiet">{t.chStrainHint}</p>
          <div className="scroll" tabIndex={0} role="group" aria-label={t.chStrain}>
            <table className="people-table">
              <thead><tr>
                <Head k="name">{t.name}</Head><Head k="strain">{t.col.strain}</Head><Head k="hours">{t.kpiHours}</Head><Head k="nights">{t.nightsCol}</Head><Head k="weekends">{t.weekendsCol}</Head>
                <th scope="col">{t.col.free}</th><th scope="col">{t.col.longest}</th><th scope="col">{t.col.shortest}</th><th scope="col">{t.col.lone}</th><th scope="col">{t.col.pref}</th><th scope="col">{t.col.wishes}</th><th scope="col">{t.col.rot}</th>
              </tr></thead>
              <tbody>{sorted.map(x => (
                <tr key={x.id}><th scope="row">{x.name}</th>
                  <td><span className="meter"><span className="track" aria-hidden="true"><i className="fill-ink" style={{ width: `${x.strain}%` }} /></span><span className="num">{x.strain}</span></span></td>
                  <td className="num">{num(x.hours)}{!x.onCall && <span className="quiet"> {fmtSigned(lang, x.diff, 0)}</span>}</td><td className="num">{x.nights}</td><td className="num">{x.weekends}</td><td className="num">{x.freeWeekends}/{p.weeks}</td><td className="num">{x.longestRun}</td>
                  <td className="num">{x.shortestRest === null ? '–' : `${num(x.shortestRest)} ${t.h}`}</td><td className="num">{x.loneDaysOff}</td><td className="num">{x.total ? fmtPct(lang, (x.preferred + x.neutral) / x.total) : '–'}</td>
                  <td className="num">{x.wishes ? `${x.wishesMet}/${x.wishes}` : '–'}</td><td className="num">{x.rotationKept === null ? '–' : fmtPct(lang, x.rotationKept)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>

      </div>
      </More>
    </main>
  )
}

function Utilization({ p, a, t, lang }: { p: Project; a: A; t: T; lang: Lang }) {
  const u = a.utilization
  const cell = (v: number | null, key: number | string, label: string) => (
    <td key={key} className={`num ${v === null ? 'na' : p.open && v < 0.995 ? 'low' : ''}`} style={{ '--v': `${Math.min(100, (v ?? 0) * 100) / 2.2}%` } as CSSProperties} data-tip={v === null ? undefined : `${label}: ${fmtPct(lang, v)}`}>{v === null ? '' : Math.round(v * 100)}</td>
  )
  return (
    <table className="util">
      <thead><tr><td />{t.weekdays.map(w => <th key={w} scope="col">{w}</th>)}<th scope="col">{t.allDays}</th></tr></thead>
      <tbody>
        {p.shifts.map((s, i) => <tr key={s.id}><th scope="row"><span className={`lid tint-${s.color}`} aria-hidden="true">{s.letter[lang]}</span><span className="pref-name">{s.name[lang]}</span></th>
          {u.cells[i].map((v, d) => cell(v, d, `${s.name[lang]}, ${t.weekdaysLong[d]}`))}{cell(u.byShift[i], 'all', s.name[lang])}</tr>)}
        {p.shifts.length > 1 && <tr><th scope="row">{t.allDays}</th>{u.byDay.map((v, d) => cell(v, d, t.weekdaysLong[d]))}{cell(u.total, 'all', t.util)}</tr>}
      </tbody>
    </table>
  )
}

/** Planned against agreed hours, person by week. Whole shifts make single weeks swing, so only the average is marked. */
function StaffUse({ people, p, a, t, lang }: { people: PersonStats[]; p: Project; a: A; t: T; lang: Lang }) {
  const cell = (v: number | null, key: number | string, tip: string) => (
    <td key={key} className={`num ${v === null ? 'na' : key !== 'all' ? '' : v < 0.895 ? 'low' : v > 1.105 ? 'high' : ''}`} style={{ '--v': `${Math.min(125, (v ?? 0) * 100) / 2.2}%` } as CSSProperties} data-tip={v === null ? undefined : tip}>{v === null ? <span className="quiet" aria-label={t.away}>–</span> : Math.round(v * 100)}</td>
  )
  const weeks = Array.from({ length: p.weeks }, (_, w) => isoWeek(addDays(p.start, w * 7)))
  return (
    <div className="scroll" tabIndex={0} role="group" aria-label={t.staffUtil}>
      <table className="util staff-use" style={{ '--weeks': p.weeks } as CSSProperties}>
        <thead><tr><td /><th scope="col">{t.average}</th>{weeks.map((n, w) => <th key={w} scope="col"><span className="visually-hidden">{t.week} </span><span aria-hidden="true">{t.weekShort} </span>{n}</th>)}</tr></thead>
        <tbody>
          {people.map(x => <tr key={x.id}><th scope="row">{x.name}</th>{cell(x.use, 'all', `${x.name}: ${fmtNum(lang, x.hours)} ${t.h}, ${fmtPct(lang, x.use ?? 0)}`)}{x.weekUse.map((v, w) => cell(v, w, `${x.name}, ${t.week.toLowerCase()} ${weeks[w]}: ${fmtNum(lang, x.weekPlanned[w])} ${t.h}, ${fmtPct(lang, v ?? 0)}`))}</tr>)}
          {people.length > 1 && <tr><th scope="row">{t.everyone}</th>{cell(a.staffUse.total, 'all', `${t.staffUtil}: ${fmtPct(lang, a.staffUse.total ?? 0)}`)}{a.staffUse.byWeek.map((v, w) => cell(v, w, `${t.week} ${weeks[w]}: ${fmtPct(lang, v ?? 0)}`))}</tr>}
        </tbody>
      </table>
    </div>
  )
}

function Diverging({ people, t, lang }: { people: PersonStats[]; t: T; lang: Lang }) {
  const cols = ([[t.nightsCol, (x: PersonStats) => [x.nights, x.expNights]], [t.weekendsCol, (x: PersonStats) => [x.weekends, x.expWeekends]]] as const).filter(([, f]) => people.some(x => f(x).some(n => n > 0)))
  const max = Math.max(1, ...people.flatMap(x => cols.map(([, f]) => { const [h, w] = f(x); return Math.abs(h - w) })))
  return (
    <table className="diverging">
      <thead><tr><td />{cols.map(([l]) => <th key={l} scope="col">{l}</th>)}</tr></thead>
      <tbody>{people.map(x => (
        <tr key={x.id}><th scope="row">{x.name}</th>{cols.map(([l, f]) => {
          const [have, want] = f(x), d = have - want, w = (50 * Math.abs(d)) / max
          return <td key={l} tabIndex={0} data-tip={`${x.name}, ${l.toLowerCase()}: ${have}, ${t.share} ${fmtNum(lang, want)}`}><span className="dv"><span className="dv-track" aria-hidden="true"><i className={d > 0 ? 'over' : 'under'} style={d > 0 ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }} /></span><span className="num">{fmtSigned(lang, d)}</span></span></td>
        })}</tr>
      ))}</tbody>
    </table>
  )
}
