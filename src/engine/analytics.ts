import type { Gap, Issue, Project } from './types'
import { compile, counts, findGaps, HISTORY, overlap, rowIssues, toRow, whyNot, type Ctx, type Reason } from './rules'
import { fromDay, holidayOn, toDay } from './dates'

export interface PersonStats {
  id: string; name: string
  hours: number; contract: number; target: number; onCall: boolean
  shifts: number[]; total: number
  nights: number; expNights: number
  weekends: number; expWeekends: number; freeWeekends: number
  preferred: number; neutral: number; avoided: number; wishesMet: number; wishes: number
  longestRun: number; quickReturns: number; loneDaysOff: number; shortestRest: number | null
  rotationKept: number | null
  strain: number
  cost: number
}
export interface Analytics {
  ctx: Ctx; rows: Int8Array[]
  needed: number; filled: number
  issues: Issue[]; gaps: Gap[]
  people: PersonStats[]
  /** [weekday][hour] average people at work and needed */
  onDuty: number[][]; wanted: number[][]
  daily: { date: string; need: number[]; have: number[] }[]
  prefScore: number | null
  fairness: { hours: number; nights: number; weekends: number; score: number }
  cost: { base: number; evening: number; night: number; sunday: number; total: number } | null
  totalHours: number
}

/** 100 = everyone exactly at their fair share; falls with the average miss relative to the average share. */
export const evenness = (have: number[], want: number[]): number => {
  const sum = want.reduce((a, b) => a + b, 0)
  if (!sum) return 100
  const miss = have.reduce((n, h, i) => n + Math.abs(h - want[i]), 0)
  return Math.max(0, Math.round(100 * (1 - miss / sum)))
}

export function analyse(p: Project): Analytics {
  const c = compile(p), rows = p.employees.map((_, e) => toRow(c, e))
  const n = counts(c, rows), S = c.S
  const issues = rows.flatMap((r, e) => rowIssues(c, e, r))
  let needed = 0, filled = 0
  for (let k = 0; k < n.length; k++) { needed += c.need[k]; filled += Math.min(n[k], c.need[k]) }

  const daily: Analytics['daily'] = []
  for (let d = 0; d < c.days; d++) {
    const range = [...Array(S).keys()]
    daily.push({
      date: fromDay(c.day0 + d),
      need: range.map(s => c.need[d * S + s]), have: range.map(s => n[d * S + s]),
    })
  }

  const grid = () => Array.from({ length: 7 }, () => Array<number>(24).fill(0))
  const onDuty = grid(), wanted = grid()
  for (let d = 0; d < c.days; d++) for (let s = 0; s < S; s++) {
    for (let h = 0; h < 48; h++) {
      const part = Math.max(0, Math.min(c.end[s], (h + 1) * 60) - Math.max(c.start[s], h * 60)) / 60 / p.weeks
      if (!part) continue
      const wd = (d + (h >= 24 ? 1 : 0)) % 7
      onDuty[wd][h % 24] += part * n[d * S + s]
      wanted[wd][h % 24] += part * c.need[d * S + s]
    }
  }

  const money = { base: 0, evening: 0, night: 0, sunday: 0 }
  const people = p.employees.map((e, i): PersonStats => {
    const row = rows[i], shifts = Array<number>(S).fill(0)
    let hours = 0, nights = 0, weekends = 0, pref = 0, neutral = 0, avoided = 0, longest = 0, run = 0, quick = 0, lone = 0
    let shortest: number | null = null, last = -1, lastI = -99, kept = 0, judged = 0, cost = 0, wishes = 0, wishesMet = 0, free = 0
    for (let k = 0; k < c.N; k++) {
      const s = row[k], d = k - HISTORY
      if (s >= 0) run = lastI === k - 1 ? run + 1 : 1
      if (d >= 0) {
        if (c.absent[i][d] === 2) { wishes++; if (s < 0) wishesMet++ }
        if (d % 7 === 6 && s < 0 && row[k - 1] < 0) free++
        const pt = c.pattern[i]
        if (pt && c.absent[i][d] !== 1) { judged++; if (pt[d] === s) kept++ }
      }
      if (s < 0) continue
      if (d >= 0) {
        shifts[s]++; hours += c.paid[s]
        if (c.night[s]) nights++
        if (d % 7 >= 5) weekends++
        const v = c.pref[i][d * S + s]
        if (v > 0) pref++; else if (v < 0) avoided++; else neutral++
        longest = Math.max(longest, run)
        if (last >= 0) {
          const rest = (k * 1440 + c.start[s] - lastI * 1440 - c.end[last]) / 60
          shortest = Math.min(shortest ?? Infinity, rest)
          if (rest < 11) quick++
          if (k - lastI === 2) lone++
          const mode = e.rotation.mode
          if ((mode === 'forward' || mode === 'backward' || mode === 'steady') && last !== s) {
            judged++
            const up = c.rank[s] > c.rank[last]
            if (mode === 'forward' ? up || c.night[last] : mode === 'backward' ? !up || (c.night[s] && c.rank[last] === 0) : false) kept++
          } else if (mode === 'steady') { judged++; kept++ }
        }
        const factor = c.paid[s] / (p.shifts[s].duration / 60)
        const isSun = (x: number) => x % 7 === 6 || (p.rules.holidays !== 'normal' && !!holidayOn(c.day0 + x))
        const sunMin = (isSun(d) ? Math.min(c.end[s], 1440) - c.start[s] : 0) + (isSun(d + 1) ? Math.max(0, c.end[s] - 1440) : 0)
        const b = c.paid[s] * e.wage
        const ev = (overlap(c.start[s], c.end[s] - c.start[s], 18 * 60, 23 * 60) / 60) * factor * e.wage * (p.rules.payEvening / 100)
        const ni = (overlap(c.start[s], c.end[s] - c.start[s], 23 * 60, 6 * 60) / 60) * factor * e.wage * (p.rules.payNight / 100)
        const su = (sunMin / 60) * factor * e.wage * (p.rules.paySunday / 100)
        money.base += b; money.evening += ev; money.night += ni; money.sunday += su
        cost += b + ev + ni + su
      }
      last = s; lastI = k
    }
    const total = shifts.reduce((a, b) => a + b, 0)
    // Rundi's own index: share of nights, tight turnarounds, long runs, lone days off, hours above contract
    const w = p.weeks
    const strain = !total ? 0 : Math.min(100, Math.round(
      (nights / w) * 9 + (quick / w) * 14 + Math.max(0, longest - 4) * 7 + (lone / w) * 9 + (weekends / w) * 6
      + (e.hours ? Math.max(0, hours / w - e.hours) * 2 : 0)))
    return {
      id: e.id, name: e.name, hours, contract: c.contract[i], target: c.target[i], onCall: e.hours === 0, shifts, total,
      nights, expNights: c.expNights[i], weekends, expWeekends: c.expWeekends[i], freeWeekends: free,
      preferred: pref, neutral, avoided, wishes, wishesMet, longestRun: longest, quickReturns: quick, loneDaysOff: lone,
      shortestRest: shortest, rotationKept: judged ? kept / judged : null, strain, cost,
    }
  })

  const staff = people.filter(x => !x.onCall)
  // judge the split of what was actually worked, not the size of the workload
  const scaled = (have: number[], want: number[]) => {
    const h = have.reduce((a, b) => a + b, 0), w = want.reduce((a, b) => a + b, 0)
    return evenness(have, w ? want.map(x => (x * h) / w) : want)
  }
  const fh = scaled(staff.map(x => x.hours), staff.map(x => x.target))
  const fn = scaled(staff.map(x => x.nights), staff.map(x => x.expNights))
  const fw = scaled(staff.map(x => x.weekends), staff.map(x => x.expWeekends))
  const good = people.reduce((a, x) => a + x.preferred + x.neutral, 0), all = people.reduce((a, x) => a + x.total, 0)
  const total = money.base + money.evening + money.night + money.sunday
  return {
    ctx: c, rows, needed, filled, issues, gaps: findGaps(c, rows), people, onDuty, wanted, daily,
    prefScore: all ? good / all : null,
    fairness: { hours: fh, nights: fn, weekends: fw, score: Math.round((fh + fn + fw) / 3) },
    cost: total ? { ...money, total } : null,
    totalHours: people.reduce((a, x) => a + x.hours, 0),
  }
}

/** Per day and shift: how many others could step in without breaking a rule; null where nobody is needed. */
export const standby = (a: Analytics): (number | null)[][] => a.daily.map((day, d) => day.need.map((need, s) =>
  need ? a.rows.reduce((m, r, e) => m + (r[d + HISTORY] < 0 && whyNot(a.ctx, e, r, d, s) === null ? 1 : 0), 0) : null))

/** For one open shift: who could take it, and what stops everyone else. */
export function candidates(a: Analytics, date: string, shiftId: string) {
  const d = toDay(date) - a.ctx.day0, s = a.ctx.p.shifts.findIndex(x => x.id === shiftId)
  const can: { id: string; name: string; diff: number; pref: number }[] = []
  const stopped = new Map<NonNullable<Reason>, number>()
  a.rows.forEach((row, e) => {
    const r = whyNot(a.ctx, e, row, d, s)
    const x = a.people[e]
    if (r === null) can.push({ id: x.id, name: x.name, diff: x.hours - x.target, pref: a.ctx.pref[e][d * a.ctx.S + s] })
    else stopped.set(r, (stopped.get(r) ?? 0) + 1)
  })
  can.sort((x, y) => y.pref - x.pref || x.diff - y.diff)
  return { can, stopped: [...stopped].sort((x, y) => y[1] - x[1]) }
}
