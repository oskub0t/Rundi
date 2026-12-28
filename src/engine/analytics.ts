import type { Gap, Issue, Project } from './types'
import { compile, coverage, findGaps, HISTORY, presence, rowIssues, sliceOf, timesOf, toRow, whyNot, type Ctx, type Reason } from './rules'
import { fromDay, toDay } from './dates'

export interface PersonStats {
  id: string; name: string
  hours: number; contract: number; target: number; targetMax: number; onCall: boolean
  /** hours above (+) or below (-) the target, 0 inside an agreed range */
  diff: number
  /** planned hours as a share of the agreed ones, for the period and week by week; anywhere inside a range is 1; null = none agreed or away */
  use: number | null; weekUse: (number | null)[]; weekPlanned: number[]
  /** no hours given: the target is an even share */
  shared: boolean
  shifts: number[]; total: number
  nights: number; expNights: number
  weekends: number; expWeekends: number; freeWeekends: number
  preferred: number; neutral: number; avoided: number; wishesMet: number; wishes: number
  longestRun: number; quickReturns: number; loneDaysOff: number; shortestRest: number | null
  rotationKept: number | null
  strain: number
}
export interface Analytics {
  ctx: Ctx; rows: Int8Array[]
  /** people present, slice by slice; see coverage() */
  cover: Int16Array
  needed: number; filled: number
  issues: Issue[]; gaps: Gap[]
  /** shifts with more people than their upper limit */
  over: { date: string; shiftId: string; extra: number }[]
  people: PersonStats[]
  /** [weekday][hour] average people at work and needed */
  onDuty: number[][]; wanted: number[][]
  /** have = people there throughout the shift, or the busiest moment when that is too many */
  daily: { date: string; need: number[]; max: number[]; have: number[] }[]
  /** capacity: planned hours as a share of the hours at the most people per shift, 0–1; null where nothing is open */
  utilization: { total: number | null; byDay: (number | null)[]; byShift: (number | null)[]; cells: (number | null)[][]; byWeek: (number | null)[]; empty: number }
  /** everyone with agreed hours together */
  staffUse: { total: number | null; byWeek: (number | null)[] }
  prefScore: number | null
  fairness: { hours: number; nights: number; weekends: number; score: number }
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
  const cover = coverage(c, rows), S = c.S, seen = Array.from({ length: c.days * S }, (_, k) => presence(c, cover, k))
  // people there, averaged over the length of the shift
  const n = seen.map(([lo, hi], k) => (lo === hi ? lo : c.slices[k % S].reduce((x, q, i) => x + q.share * cover[sliceOf(c, k) + i], 0)))
  const issues = rows.flatMap((r, e) => rowIssues(c, e, r))
  let needed = 0, filled = 0
  for (let k = 0; k < n.length; k++) { needed += c.need[k]; filled += Math.min(seen[k][0], c.need[k]) }

  const daily: Analytics['daily'] = []
  for (let d = 0; d < c.days; d++) {
    const range = [...Array(S).keys()]
    daily.push({
      date: fromDay(c.day0 + d),
      need: range.map(s => c.need[d * S + s]), max: range.map(s => c.max[d * S + s]), have: range.map(s => { const [lo, hi] = seen[d * S + s]; return hi > c.max[d * S + s] ? hi : lo }),
    })
  }

  const over = daily.flatMap(x => x.have.flatMap((h, s) => (h > x.max[s] ? [{ date: x.date, shiftId: p.shifts[s].id, extra: h - x.max[s] }] : [])))

  const grid = () => Array.from({ length: 7 }, () => Array<number>(24).fill(0))
  const onDuty = grid(), wanted = grid()
  const hourly = (d: number, x: { start: number; end: number }, add: (wd: number, h: number, part: number) => void) => {
    for (let h = 0; h < 72; h++) {
      const part = Math.max(0, Math.min(x.end, (h + 1) * 60) - Math.max(x.start, h * 60)) / 60 / p.weeks
      if (part) add((d + ((h / 24) | 0)) % 7, h % 24, part)
    }
  }
  for (let d = 0; d < c.days; d++) {
    rows.forEach((r, e) => { const s = r[d + HISTORY]; if (s >= 0) hourly(d, timesOf(c, e, d, s), (wd, h, part) => { onDuty[wd][h] += part }) })
    const today = grid()
    for (let s = 0; s < S; s++) hourly(d, c.std[s], (wd, h, part) => { const v = part * c.need[d * S + s]; today[wd][h] = p.open ? Math.max(today[wd][h], v) : today[wd][h] + v })
    today.forEach((x, wd) => x.forEach((v, h) => { wanted[wd][h] += v }))
  }

  let empty = 0
  const usedW = Array<number>(p.weeks).fill(0), fullW = Array<number>(p.weeks).fill(0)
  const used = Array.from({ length: S }, () => Array<number>(7).fill(0)), full = Array.from({ length: S }, () => Array<number>(7).fill(0))
  for (let d = 0; d < c.days; d++) for (let s = 0; s < S; s++) {
    const k = d * S + s
    if (c.max[k]) { used[s][d % 7] += n[k] * c.paid[s]; full[s][d % 7] += c.max[k] * c.paid[s] }
    if (c.max[k]) { const w = (d / 7) | 0; usedW[w] += n[k] * c.paid[s]; fullW[w] += c.max[k] * c.paid[s]; empty += Math.max(0, c.max[k] - seen[k][0]) }
  }
  const sum = (x: number[]) => x.reduce((a, b) => a + b, 0), ratio = (u: number, f: number) => (f ? u / f : null)
  const utilization: Analytics['utilization'] = {
    total: ratio(sum(used.flat()), sum(full.flat())),
    byDay: [0, 1, 2, 3, 4, 5, 6].map(d => ratio(sum(used.map(x => x[d])), sum(full.map(x => x[d])))),
    byShift: used.map((x, s) => ratio(sum(x), sum(full[s]))),
    cells: used.map((x, s) => x.map((u, d) => ratio(u, full[s][d]))),
    byWeek: usedW.map((u, w) => ratio(u, fullW[w])), empty,
  }

  // agreed hours a plan is measured against: the plan itself inside a range, otherwise the nearer end
  const agreed = (h: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, h))
  const refs: { have: number; want: number }[][] = []
  const people = p.employees.map((e, i): PersonStats => {
    const row = rows[i], shifts = Array<number>(S).fill(0)
    const weekPlanned = Array<number>(p.weeks).fill(0)
    let hours = 0, nights = 0, weekends = 0, pref = 0, neutral = 0, avoided = 0, longest = 0, run = 0, quick = 0, lone = 0
    let shortest: number | null = null, last = -1, lastI = -99, kept = 0, judged = 0, wishes = 0, wishesMet = 0, free = 0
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
        const x = timesOf(c, i, k, s)
        shifts[s]++; hours += x.paid; weekPlanned[(d / 7) | 0] += x.paid
        if (x.night) nights++
        if (d % 7 >= 5) weekends++
        const v = c.pref[i][d * S + s]
        if (v > 0) pref++; else if (v < 0) avoided++; else neutral++
        longest = Math.max(longest, run)
        if (last >= 0) {
          const rest = (k * 1440 + x.start - lastI * 1440 - timesOf(c, i, lastI, last).end) / 60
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
      }
      last = s; lastI = k
    }
    const total = shifts.reduce((a, b) => a + b, 0)
    // Rundi's own index: share of nights, tight turnarounds, long runs, lone days off, hours above contract
    const w = p.weeks
    const strain = !total ? 0 : Math.min(100, Math.round(
      (nights / w) * 9 + (quick / w) * 14 + Math.max(0, longest - 4) * 7 + (lone / w) * 9 + (weekends / w) * 6
      + (e.hours ? Math.max(0, hours / w - Math.max(e.hours, e.hoursMax ?? 0)) * 2 : 0)))
    const want = agreed(hours, c.contract[i], c.contractMax[i]), has = !!e.hours && c.contract[i] > 0
    refs.push(has ? c.weekHours[i].map((r, k) => ({ have: r ? weekPlanned[k] : 0, want: r ? agreed(weekPlanned[k], r[0], r[1]) : 0 })).concat({ have: hours, want }) : [])
    return {
      use: has ? hours / want : null, weekPlanned,
      weekUse: c.weekHours[i].map((r, k) => (r ? ratio(weekPlanned[k], agreed(weekPlanned[k], r[0], r[1])) : null)),
      targetMax: c.targetMax[i], diff: hours - agreed(hours, c.target[i], c.targetMax[i]),
      id: e.id, name: e.name, hours, contract: c.contract[i], target: c.target[i], onCall: e.hours === 0, shared: e.hours === null, shifts, total,
      nights, expNights: c.expNights[i], weekends, expWeekends: c.expWeekends[i], freeWeekends: free,
      preferred: pref, neutral, avoided, wishes, wishesMet, longestRun: longest, quickReturns: quick, loneDaysOff: lone,
      shortestRest: shortest, rotationKept: judged ? kept / judged : null, strain,
    }
  })

  const staff = people.filter(x => !x.onCall)
  // judge the split of what was actually worked, not the size of the workload
  const scaled = (have: number[], want: number[]) => {
    const h = have.reduce((a, b) => a + b, 0), w = want.reduce((a, b) => a + b, 0)
    return evenness(have, w ? want.map(x => (x * h) / w) : want)
  }
  const fh = scaled(staff.map(x => x.hours), staff.map(x => x.hours - x.diff))
  const fn = scaled(staff.map(x => x.nights), staff.map(x => x.expNights))
  const fw = scaled(staff.map(x => x.weekends), staff.map(x => x.expWeekends))
  const team = (k: number) => { const r = refs.filter(x => x.length).map(x => x[k]); return ratio(sum(r.map(x => x.have)), sum(r.map(x => x.want))) }
  const good = people.reduce((a, x) => a + x.preferred + x.neutral, 0), all = people.reduce((a, x) => a + x.total, 0)
  return {
    ctx: c, rows, cover, needed, filled, issues, over, gaps: findGaps(c, rows), people, onDuty, wanted, daily, utilization,
    staffUse: { total: team(p.weeks), byWeek: Array.from({ length: p.weeks }, (_, w) => team(w)) },
    prefScore: all ? good / all : null,
    fairness: { hours: fh, nights: fn, weekends: fw, score: Math.round((fh + fn + fw) / 3) },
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
    if (r === null) can.push({ id: x.id, name: x.name, diff: x.diff, pref: a.ctx.pref[e][d * a.ctx.S + s] })
    else stopped.set(r, (stopped.get(r) ?? 0) + 1)
  })
  can.sort((x, y) => y.pref - x.pref || x.diff - y.diff)
  return { can, stopped: [...stopped].sort((x, y) => y[1] - x[1]) }
}
